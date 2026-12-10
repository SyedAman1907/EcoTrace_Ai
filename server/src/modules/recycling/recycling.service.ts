import { Prisma, WasteBatchStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors';
import { generateCertificateNumber, generateSecureToken } from '../../utils/crypto';
import { validateStateTransition } from '../waste/stateMachine';
import { verifyMassBalance } from './massBalance';
import { rewardsService } from '../rewards/rewards.service';
import { calculateAndRecordImpact } from '../analytics/impact.service';
import { emitBatchUpdate, emitUserNotification } from '../../sockets/socket';
import { emailService } from '../../services/email.service';

export const recyclingService = {
  async listCenters(filters?: { city?: string; plastic?: string; approvedOnly?: boolean }) {
    return prisma.recyclingCenter.findMany({
      where: {
        deletedAt: null,
        ...(filters?.approvedOnly !== false ? { isApproved: true, isOperational: true } : {}),
        ...(filters?.city
          ? { city: { contains: filters.city, mode: 'insensitive' } }
          : {}),
        ...(filters?.plastic
          ? { supportedPlastics: { has: filters.plastic.toUpperCase() } }
          : {}),
      },
      select: {
        id: true,
        centerName: true,
        address: true,
        city: true,
        state: true,
        latitude: true,
        longitude: true,
        supportedPlastics: true,
        storageCapacityKg: true,
        currentStorageKg: true,
        dailyCapacityKg: true,
        isOperational: true,
        isApproved: true,
      },
      orderBy: { centerName: 'asc' },
    });
  },

  async receiveBatch(params: {
    batchId: string;
    centerUserId: string;
    receivedWeightKg: number;
    confirmedCategory?: string;
    contaminationNotes?: string;
    accept: boolean;
  }) {
    if (params.receivedWeightKg <= 0) {
      throw new BadRequestError('Received weight must be positive');
    }

    const center = await prisma.recyclingCenter.findUnique({
      where: { userId: params.centerUserId },
    });
    if (!center || !center.isApproved) {
      throw new ForbiddenError('Approved recycling center profile required');
    }

    const batch = await prisma.wasteBatch.findUnique({
      where: { id: params.batchId },
      include: { plasticType: true, deliveryRecord: true },
    });
    if (!batch) throw new NotFoundError('Waste batch not found');

    const targetStatus: WasteBatchStatus = params.accept ? 'RECEIVED' : 'REJECTED';
    validateStateTransition(batch.status, targetStatus, 'RECYCLING_CENTER', batch.deliveryMode);

    if (params.accept) {
      const availableStorage = Number(center.storageCapacityKg) - Number(center.currentStorageKg);
      if (params.receivedWeightKg > availableStorage) {
        throw new ConflictError(
          `Recycling center storage capacity exceeded (${availableStorage} kg remaining)`
        );
      }
    }

    const collectedWeight = batch.collectedWeightKg ? Number(batch.collectedWeightKg) : null;
    let discrepancyFlagged = false;
    let discrepancyReason: string | null = null;

    if (collectedWeight && collectedWeight > 0) {
      const diffPct = Math.abs(params.receivedWeightKg - collectedWeight) / collectedWeight * 100;
      if (diffPct > env.MASS_BALANCE_TOLERANCE_PERCENT) {
        discrepancyFlagged = true;
        discrepancyReason = `Receipt weight (${params.receivedWeightKg} kg) differs from collected weight (${collectedWeight} kg) by ${diffPct.toFixed(2)}%`;
      }
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.wasteBatch.update({
        where: { id: batch.id },
        data: {
          status: targetStatus,
          recyclingCenterId: center.id,
          receivedWeightKg: new Prisma.Decimal(params.receivedWeightKg),
          remainingInventoryKg: params.accept
            ? new Prisma.Decimal(params.receivedWeightKg)
            : new Prisma.Decimal(0),
          requiresManualReview: discrepancyFlagged || batch.requiresManualReview,
        },
      });

      if (params.accept) {
        await tx.recyclingCenter.update({
          where: { id: center.id },
          data: {
            currentStorageKg: { increment: new Prisma.Decimal(params.receivedWeightKg) },
          },
        });

        if (batch.plasticTypeId) {
          await tx.recyclingInventory.upsert({
            where: {
              recyclingCenterId_plasticTypeId: {
                recyclingCenterId: center.id,
                plasticTypeId: batch.plasticTypeId,
              },
            },
            update: {
              availableWeightKg: { increment: new Prisma.Decimal(params.receivedWeightKg) },
              totalReceivedKg: { increment: new Prisma.Decimal(params.receivedWeightKg) },
            },
            create: {
              recyclingCenterId: center.id,
              plasticTypeId: batch.plasticTypeId,
              availableWeightKg: new Prisma.Decimal(params.receivedWeightKg),
              totalReceivedKg: new Prisma.Decimal(params.receivedWeightKg),
            },
          });
        }
      }

      if (batch.deliveryRecord) {
        await tx.deliveryRecord.update({
          where: { id: batch.deliveryRecord.id },
          data: { deliveredAt: new Date() },
        });
      }

      if (discrepancyFlagged) {
        await tx.fraudAlert.create({
          data: {
            wasteBatchId: batch.id,
            userId: batch.contributorId,
            riskScore: 65,
            severity: 'HIGH',
            status: 'OPEN',
            anomalies: ['COLLECTION_RECEIPT_WEIGHT_DISCREPANCY'],
            explanation: discrepancyReason!,
            recommendedAction: 'Review collection and receipt weight logs before finalizing rewards.',
          },
        });
      }

      await tx.trackingHistory.create({
        data: {
          wasteBatchId: batch.id,
          previousStatus: batch.status,
          newStatus: targetStatus,
          actorId: params.centerUserId,
          location: `${center.centerName}, ${center.city}`,
          remarks: params.accept
            ? `Received ${params.receivedWeightKg} kg at recycling center.${discrepancyReason ? ` Note: ${discrepancyReason}` : ''}`
            : `Batch rejected at recycling center. ${params.contaminationNotes || ''}`.trim(),
        },
      });

      emitBatchUpdate(batch.id, batch.contributorId, {
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        status: targetStatus,
        receivedWeightKg: params.receivedWeightKg,
      });

      return updated;
    }, { maxWait: 10000, timeout: 20000 });
  },

  async verifyRecycling(params: {
    batchId: string;
    centerUserId: string;
    confirmedCategory: string;
    recycledWeightKg: number;
    rejectedWeightKg: number;
    processingLossKg: number;
    contaminationNotes?: string;
    discrepancyReason?: string;
    evidenceUrls?: string[];
    recyclingMethod?: string;
  }) {
    const center = await prisma.recyclingCenter.findUnique({
      where: { userId: params.centerUserId },
    });
    if (!center || !center.isApproved) {
      throw new ForbiddenError('Approved recycling center profile required');
    }

    const batch = await prisma.wasteBatch.findUnique({
      where: { id: params.batchId },
      include: { plasticType: true },
    });
    if (!batch) throw new NotFoundError('Waste batch not found');

    if (!['RECEIVED', 'PROCESSING', 'PARTIALLY_RECYCLED'].includes(batch.status)) {
      throw new BadRequestError(`Batch in status ${batch.status} cannot undergo recycling verification`);
    }

    const receivedWeightKg = Number(batch.receivedWeightKg || 0);
    if (receivedWeightKg <= 0) {
      throw new BadRequestError('Batch must have a verified receivedWeightKg before recycling');
    }

    const mb = verifyMassBalance({
      receivedWeightKg,
      recycledWeightKg: params.recycledWeightKg,
      rejectedWeightKg: params.rejectedWeightKg,
      processingLossKg: params.processingLossKg,
      collectedWeightKg: batch.collectedWeightKg ? Number(batch.collectedWeightKg) : null,
      tolerancePercent: env.MASS_BALANCE_TOLERANCE_PERCENT,
    });

    const isPartial = mb.remainingInventoryKg > 0;
    const nextStatus: WasteBatchStatus = isPartial ? 'PARTIALLY_RECYCLED' : 'RECYCLED';

    const plasticType =
      (await prisma.plasticType.findUnique({ where: { code: params.confirmedCategory } })) ||
      batch.plasticType;

    return prisma.$transaction(async (tx) => {
      const record = await tx.recyclingRecord.create({
        data: {
          wasteBatchId: batch.id,
          recyclingCenterId: center.id,
          confirmedCategory: params.confirmedCategory,
          receivedWeightKg: new Prisma.Decimal(receivedWeightKg),
          recycledWeightKg: new Prisma.Decimal(params.recycledWeightKg),
          rejectedWeightKg: new Prisma.Decimal(params.rejectedWeightKg),
          processingLossKg: new Prisma.Decimal(params.processingLossKg),
          remainingInventoryKg: new Prisma.Decimal(mb.remainingInventoryKg),
          contaminationNotes: params.contaminationNotes,
          discrepancyFlagged: mb.discrepancyFlagged,
          discrepancyReason: params.discrepancyReason || mb.discrepancyReason,
          massBalanceVerified: true,
          evidenceUrls: params.evidenceUrls || [],
          recyclingMethod: params.recyclingMethod || 'MECHANICAL',
          processedById: params.centerUserId,
        },
      });

      // Update inventory
      if (plasticType) {
        const processedTotal =
          params.recycledWeightKg + params.rejectedWeightKg + params.processingLossKg;
        await tx.recyclingInventory.upsert({
          where: {
            recyclingCenterId_plasticTypeId: {
              recyclingCenterId: center.id,
              plasticTypeId: plasticType.id,
            },
          },
          update: {
            availableWeightKg: new Prisma.Decimal(mb.remainingInventoryKg),
            totalRecycledKg: { increment: new Prisma.Decimal(params.recycledWeightKg) },
          },
          create: {
            recyclingCenterId: center.id,
            plasticTypeId: plasticType.id,
            availableWeightKg: new Prisma.Decimal(mb.remainingInventoryKg),
            totalReceivedKg: new Prisma.Decimal(receivedWeightKg),
            totalRecycledKg: new Prisma.Decimal(params.recycledWeightKg),
          },
        });

        await tx.recyclingCenter.update({
          where: { id: center.id },
          data: {
            currentStorageKg: {
              decrement: new Prisma.Decimal(Math.min(processedTotal, Number(center.currentStorageKg))),
            },
          },
        });
      }

      // Credit rewards atomically if not partial & not already credited & not flagged for fraud block
      let rewardResult = null;
      let finalStatus: WasteBatchStatus = nextStatus;

      if (!isPartial && plasticType && params.recycledWeightKg > 0 && !batch.rewardCredited) {
        rewardResult = await rewardsService.creditRecyclingReward(tx, {
          contributorId: batch.contributorId,
          wasteBatchId: batch.id,
          batchNumber: batch.batchNumber,
          plasticTypeId: plasticType.id,
          recycledWeightKg: params.recycledWeightKg,
          isCleanSegregated: batch.isCleanSegregated,
          idempotencyKey: `REWARD:BATCH:${batch.id}`,
        });
        if (rewardResult.pointsCredited > 0) {
          finalStatus = 'REWARD_CREDITED';
        }
      }

      const updatedBatch = await tx.wasteBatch.update({
        where: { id: batch.id },
        data: {
          status: finalStatus,
          plasticTypeId: plasticType?.id,
          recycledWeightKg: new Prisma.Decimal(params.recycledWeightKg),
          rejectedWeightKg: new Prisma.Decimal(params.rejectedWeightKg),
          processingLossKg: new Prisma.Decimal(params.processingLossKg),
          remainingInventoryKg: new Prisma.Decimal(mb.remainingInventoryKg),
        },
      });

      // Environmental impact
      let impact = null;
      if (plasticType && params.recycledWeightKg > 0) {
        impact = await calculateAndRecordImpact(tx, {
          wasteBatchId: batch.id,
          plasticTypeId: plasticType.id,
          recycledWeightKg: params.recycledWeightKg,
          recyclingMethod: params.recyclingMethod,
        });
      }

      // Generate Certificate if recycled > 0 and not partial
      let certificate = null;
      if (!isPartial && params.recycledWeightKg > 0) {
        const certCount = await tx.certificate.count();
        certificate = await tx.certificate.create({
          data: {
            certificateNumber: generateCertificateNumber(certCount + 1),
            verificationToken: generateSecureToken(20),
            wasteBatchId: batch.id,
            contributorId: batch.contributorId,
            recyclingCenterId: center.id,
            plasticCategory: params.confirmedCategory,
            recycledWeightKg: new Prisma.Decimal(params.recycledWeightKg),
          },
        });
      }

      await tx.trackingHistory.create({
        data: {
          wasteBatchId: batch.id,
          previousStatus: batch.status,
          newStatus: finalStatus,
          actorId: params.centerUserId,
          location: `${center.centerName}, ${center.city}`,
          remarks: `Mass balance verified: ${params.recycledWeightKg} kg recycled, ${params.rejectedWeightKg} kg rejected, ${params.processingLossKg} kg loss, ${mb.remainingInventoryKg} kg remaining.`,
          evidenceUrls: params.evidenceUrls || [],
        },
      });

      const notif = await tx.notification.create({
        data: {
          userId: batch.contributorId,
          type: 'RECYCLING_COMPLETED',
          title: 'Recycling Verified',
          message: `Batch ${batch.batchNumber} verified (${params.recycledWeightKg} kg recycled).${
            certificate ? ` Certificate ${certificate.certificateNumber} issued.` : ''
          }`,
          link: `/contributor/track/${batch.batchNumber}`,
        },
      });

      emitUserNotification(batch.contributorId, notif as unknown as Record<string, unknown>);
      emitBatchUpdate(batch.id, batch.contributorId, {
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        status: finalStatus,
        recycledWeightKg: params.recycledWeightKg,
        pointsCredited: rewardResult?.pointsCredited || 0,
      });

      const contributor = await tx.user.findUnique({
        where: { id: batch.contributorId },
        select: { email: true, fullName: true },
      });
      if (contributor) {
        emailService.sendRecyclingAndRewardSummary(
          contributor.email,
          contributor.fullName,
          batch.batchNumber,
          params.recycledWeightKg,
          rewardResult?.pointsCredited || 0,
          certificate?.certificateNumber
        );
      }

      return {
        batch: updatedBatch,
        recyclingRecord: record,
        massBalance: mb,
        rewardResult,
        impact,
        certificate,
      };
    }, { maxWait: 10000, timeout: 20000 });
  },
};
