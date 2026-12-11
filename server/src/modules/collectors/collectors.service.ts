import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../utils/errors';
import { generateReceiptNumber } from '../../utils/crypto';
import { validateStateTransition } from '../waste/stateMachine';
import { emitBatchUpdate, emitUserNotification } from '../../sockets/socket';
import { emailService } from '../../services/email.service';
import { rewardsService } from '../rewards/rewards.service';

export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

export const collectorsService = {
  async recommendCollectors(pickupRequestId: string) {
    const pickup = await prisma.pickupRequest.findUnique({
      where: { id: pickupRequestId },
      include: { wasteBatch: true },
    });
    if (!pickup) throw new NotFoundError('Pickup request not found');

    const batchWeight = Number(pickup.wasteBatch.estimatedWeightKg);
    const collectors = await prisma.collector.findMany({
      where: {
        isApproved: true,
        isAvailable: true,
        deletedAt: null,
      },
      include: {
        user: { select: { fullName: true, phone: true } },
        assignments: { where: { status: { in: ['PENDING', 'ACCEPTED'] } } },
      },
    });

    const scored = collectors
      .filter((c) => Number(c.maxCapacityKg) - Number(c.currentLoadKg) >= batchWeight)
      .map((c) => {
        let distanceKm: number | null = null;
        let distanceScore = 50;
        if (
          pickup.latitude &&
          pickup.longitude &&
          c.currentLat &&
          c.currentLng
        ) {
          distanceKm = haversineDistanceKm(
            Number(pickup.latitude),
            Number(pickup.longitude),
            Number(c.currentLat),
            Number(c.currentLng)
          );
          distanceScore = Math.max(0, 100 - distanceKm * 3);
        }

        const areaMatchBonus =
          pickup.city && c.serviceArea.toLowerCase().includes(pickup.city.toLowerCase())
            ? 20
            : 0;
        const workloadPenalty = c.assignments.length * 10;
        const capacityRatio =
          (Number(c.maxCapacityKg) - Number(c.currentLoadKg)) / Number(c.maxCapacityKg);
        const score = Number(
          (distanceScore * 0.5 + capacityRatio * 30 + areaMatchBonus - workloadPenalty).toFixed(2)
        );

        return {
          collectorId: c.id,
          fullName: c.user.fullName,
          vehicleType: c.vehicleType,
          serviceArea: c.serviceArea,
          availableCapacityKg: Number(
            (Number(c.maxCapacityKg) - Number(c.currentLoadKg)).toFixed(2)
          ),
          activeAssignments: c.assignments.length,
          estimatedDistanceKm: distanceKm,
          isDistanceEstimate: true,
          recommendationScore: score,
        };
      })
      .sort((a, b) => b.recommendationScore - a.recommendationScore);

    return scored;
  },

  async assignCollector(params: {
    pickupRequestId: string;
    collectorId: string;
    assignedById: string;
    isManualOverride?: boolean;
    scheduledDate?: string;
  }) {
    return prisma.$transaction(async (tx) => {
      const pickup = await tx.pickupRequest.findUnique({
        where: { id: params.pickupRequestId },
        include: { wasteBatch: true, assignments: true },
      });
      if (!pickup) throw new NotFoundError('Pickup request not found');

      const activeAssignment = pickup.assignments.find((a) =>
        ['PENDING', 'ACCEPTED'].includes(a.status)
      );
      if (activeAssignment) {
        throw new ConflictError('An active collector assignment already exists for this pickup');
      }

      const collector = await tx.collector.findUnique({
        where: { id: params.collectorId },
        include: { user: true },
      });
      if (!collector || !collector.isApproved) {
        throw new BadRequestError('Selected collector is not approved or does not exist');
      }

      const batchWeight = Number(pickup.wasteBatch.estimatedWeightKg);
      const remainingCap = Number(collector.maxCapacityKg) - Number(collector.currentLoadKg);
      if (remainingCap < batchWeight) {
        throw new ConflictError(
          `Collector capacity exceeded: remaining ${remainingCap} kg < batch ${batchWeight} kg`
        );
      }

      const assignment = await tx.collectorAssignment.create({
        data: {
          pickupRequestId: pickup.id,
          collectorId: collector.id,
          status: 'PENDING',
          isManualOverride: Boolean(params.isManualOverride),
          assignedById: params.assignedById,
        },
      });

      await tx.pickupRequest.update({
        where: { id: pickup.id },
        data: {
          status: 'ASSIGNED',
          scheduledDate: params.scheduledDate ? new Date(params.scheduledDate) : pickup.preferredDate,
        },
      });

      await tx.wasteBatch.update({
        where: { id: pickup.wasteBatchId },
        data: { status: 'COLLECTOR_ASSIGNED' },
      });

      await tx.trackingHistory.create({
        data: {
          wasteBatchId: pickup.wasteBatchId,
          previousStatus: pickup.wasteBatch.status,
          newStatus: 'COLLECTOR_ASSIGNED',
          actorId: params.assignedById,
          remarks: `Assigned to collector ${collector.user.fullName}.`,
        },
      });

      const notif = await tx.notification.create({
        data: {
          userId: collector.userId,
          type: 'PICKUP_ASSIGNED',
          title: 'New Pickup Assigned',
          message: `You have been assigned pickup for batch ${pickup.wasteBatch.batchNumber} (${batchWeight} kg).`,
          link: '/collector/pickups',
        },
      });

      emitUserNotification(collector.userId, notif as unknown as Record<string, unknown>);
      emitBatchUpdate(pickup.wasteBatchId, pickup.wasteBatch.contributorId, {
        batchId: pickup.wasteBatchId,
        status: 'COLLECTOR_ASSIGNED',
      });

      const contributor = await tx.user.findUnique({
        where: { id: pickup.wasteBatch.contributorId },
        select: { email: true, fullName: true },
      });
      if (contributor) {
        emailService.sendPickupScheduled(
          contributor.email,
          contributor.fullName,
          pickup.wasteBatch.batchNumber,
          collector.user.fullName
        );
      }

      return assignment;
    }, { maxWait: 10000, timeout: 20000 });
  },

  async respondAssignment(params: {
    assignmentId: string;
    collectorUserId: string;
    accept: boolean;
    rejectionReason?: string;
  }) {
    const collector = await prisma.collector.findUnique({ where: { userId: params.collectorUserId } });
    if (!collector) throw new ForbiddenError('Collector profile not found');

    const assignment = await prisma.collectorAssignment.findUnique({
      where: { id: params.assignmentId },
      include: { pickupRequest: { include: { wasteBatch: true } } },
    });
    if (!assignment || assignment.collectorId !== collector.id) {
      throw new NotFoundError('Assignment not found');
    }

    return prisma.$transaction(async (tx) => {
      const updated = await tx.collectorAssignment.update({
        where: { id: assignment.id },
        data: {
          status: params.accept ? 'ACCEPTED' : 'REJECTED',
          respondedAt: new Date(),
          rejectionReason: params.rejectionReason,
        },
      });

      if (params.accept) {
        await tx.pickupRequest.update({
          where: { id: assignment.pickupRequestId },
          data: { status: 'SCHEDULED' },
        });
        await tx.wasteBatch.update({
          where: { id: assignment.pickupRequest.wasteBatchId },
          data: { status: 'PICKUP_SCHEDULED' },
        });
        await tx.trackingHistory.create({
          data: {
            wasteBatchId: assignment.pickupRequest.wasteBatchId,
            previousStatus: assignment.pickupRequest.wasteBatch.status,
            newStatus: 'PICKUP_SCHEDULED',
            actorId: params.collectorUserId,
            remarks: 'Collector accepted assignment and scheduled pickup.',
          },
        });
      } else {
        await tx.pickupRequest.update({
          where: { id: assignment.pickupRequestId },
          data: { status: 'REQUESTED' },
        });
        await tx.wasteBatch.update({
          where: { id: assignment.pickupRequest.wasteBatchId },
          data: { status: 'PICKUP_REQUESTED' },
        });
      }

      return updated;
    });
  },

  async confirmCollection(params: {
    batchId: string;
    collectorUserId: string;
    verifiedCategory: string;
    measuredWeightKg: number;
    gpsLat?: number;
    gpsLng?: number;
    evidenceUrls?: string[];
    notes?: string;
    collectionOtp?: string;
    offlineSynced?: boolean;
  }) {
    if (params.measuredWeightKg <= 0) {
      throw new BadRequestError('Measured weight must be greater than 0 kg');
    }

    const collector = await prisma.collector.findUnique({ where: { userId: params.collectorUserId } });
    if (!collector || !collector.isApproved) {
      throw new ForbiddenError('Approved collector profile required');
    }

    const batch = await prisma.wasteBatch.findUnique({
      where: { id: params.batchId },
      include: { collectionRecord: true, pickupRequest: true },
    });
    if (!batch) throw new NotFoundError('Waste batch not found');
    if (batch.collectionRecord) {
      throw new ConflictError('Collection already recorded for this batch (duplicate scan prevented)');
    }
    if (
      params.collectionOtp !== undefined &&
      batch.pickupRequest?.collectionOtp &&
      params.collectionOtp !== batch.pickupRequest.collectionOtp
    ) {
      throw new BadRequestError('Invalid contributor collection OTP');
    }

    validateStateTransition(batch.status, 'COLLECTED', 'COLLECTOR', batch.deliveryMode);

    const plasticType = await prisma.plasticType.findFirst({
      where: { code: params.verifiedCategory.toUpperCase() },
    });

    return prisma.$transaction(async (tx) => {
      const record = await tx.collectionRecord.create({
        data: {
          wasteBatchId: batch.id,
          collectorId: collector.id,
          verifiedCategory: params.verifiedCategory,
          measuredWeightKg: new Prisma.Decimal(params.measuredWeightKg),
          evidenceUrls: params.evidenceUrls || [],
          gpsLat: params.gpsLat !== undefined ? new Prisma.Decimal(params.gpsLat) : undefined,
          gpsLng: params.gpsLng !== undefined ? new Prisma.Decimal(params.gpsLng) : undefined,
          receiptNumber: generateReceiptNumber(),
          notes: params.notes,
          offlineSynced: Boolean(params.offlineSynced),
        },
      });

      await tx.wasteBatch.update({
        where: { id: batch.id },
        data: {
          status: 'COLLECTED',
          collectedWeightKg: new Prisma.Decimal(params.measuredWeightKg),
          ...(plasticType ? { plasticTypeId: plasticType.id } : {}),
        },
      });

      await tx.collector.update({
        where: { id: collector.id },
        data: {
          currentLoadKg: { increment: new Prisma.Decimal(params.measuredWeightKg) },
        },
      });

      if (batch.pickupRequest) {
        await tx.pickupRequest.update({
          where: { id: batch.pickupRequest.id },
          data: { status: 'COMPLETED' },
        });
        await tx.collectorAssignment.updateMany({
          where: { pickupRequestId: batch.pickupRequest.id, collectorId: collector.id },
          data: { status: 'COMPLETED' },
        });
      }

      // Credit collection reward points immediately inside the same PostgreSQL transaction
      let rewardResult = null;
      const targetPlasticId = plasticType?.id || batch.plasticTypeId;
      if (targetPlasticId && !batch.rewardCredited) {
        rewardResult = await rewardsService.creditCollectionReward(tx, {
          contributorId: batch.contributorId,
          wasteBatchId: batch.id,
          batchNumber: batch.batchNumber,
          plasticTypeId: targetPlasticId,
          verifiedWeightKg: params.measuredWeightKg,
          isCleanSegregated: batch.isCleanSegregated,
          idempotencyKey: `COLLECTION_REWARD:${batch.id}`,
        });
      }

      await tx.trackingHistory.create({
        data: {
          wasteBatchId: batch.id,
          previousStatus: batch.status,
          newStatus: 'COLLECTED',
          actorId: params.collectorUserId,
          location: [batch.pickupCity, batch.pickupDistrict].filter(Boolean).join(', ') || 'Pickup Location',
          remarks: `Collected ${params.measuredWeightKg} kg (${params.verifiedCategory}). Receipt: ${record.receiptNumber}${
            rewardResult?.pointsCredited ? ` • Credited ${rewardResult.pointsCredited} reward points` : ''
          }`,
          evidenceUrls: params.evidenceUrls || [],
        },
      });

      emitBatchUpdate(batch.id, batch.contributorId, {
        batchId: batch.id,
        batchNumber: batch.batchNumber,
        status: 'COLLECTED',
        collectedWeightKg: params.measuredWeightKg,
        pointsCredited: rewardResult?.pointsCredited || 0,
      });

      const contributor = await tx.user.findUnique({
        where: { id: batch.contributorId },
        select: { email: true, fullName: true },
      });
      if (contributor) {
        emailService.sendCollectionConfirmed(
          contributor.email,
          contributor.fullName,
          batch.batchNumber,
          params.measuredWeightKg,
          record.receiptNumber
        );
      }

      return { record, rewardResult };
    }, { maxWait: 10000, timeout: 20000 });
  },

  async dispatchToCenter(params: {
    batchId: string;
    collectorUserId: string;
    recyclingCenterId: string;
    notes?: string;
  }) {
    const collector = await prisma.collector.findUnique({ where: { userId: params.collectorUserId } });
    if (!collector) throw new ForbiddenError('Collector profile not found');

    const batch = await prisma.wasteBatch.findUnique({ where: { id: params.batchId } });
    if (!batch) throw new NotFoundError('Waste batch not found');

    validateStateTransition(batch.status, 'IN_TRANSIT', 'COLLECTOR', batch.deliveryMode);

    return prisma.$transaction(async (tx) => {
      const delivery = await tx.deliveryRecord.create({
        data: {
          wasteBatchId: batch.id,
          collectorId: collector.id,
          recyclingCenterId: params.recyclingCenterId,
          notes: params.notes,
        },
      });

      await tx.wasteBatch.update({
        where: { id: batch.id },
        data: {
          status: 'IN_TRANSIT',
          recyclingCenterId: params.recyclingCenterId,
        },
      });

      await tx.trackingHistory.create({
        data: {
          wasteBatchId: batch.id,
          previousStatus: batch.status,
          newStatus: 'IN_TRANSIT',
          actorId: params.collectorUserId,
          remarks: 'Batch is in transit to recycling center.',
        },
      });

      emitBatchUpdate(batch.id, batch.contributorId, {
        batchId: batch.id,
        status: 'IN_TRANSIT',
      });

      return delivery;
    });
  },
};
