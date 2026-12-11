import { DeliveryMode, Prisma, Role, WasteBatchStatus } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { generateBatchNumber } from '../../utils/crypto';
import { normalizeWeightToKg, WeightUnit } from '../../utils/weight';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';
import { storageService, StoredImageResult } from '../../services/storage.service';
import { aiService, AIClassificationResult } from '../classification/ai.service';
import { generateWasteQR } from './qr.service';
import { validateStateTransition } from './stateMachine';
import { emitBatchUpdate, emitUserNotification } from '../../sockets/socket';

export interface RegisterWasteInput {
  contributorId: string;
  plasticCode?: string;
  wasteDomain?: 'PLASTIC' | 'ELECTRONIC' | 'BATTERY' | 'MIXED';
  ewasteCategory?: string;
  title?: string;
  description?: string;
  itemCount?: number;
  enteredWeightValue?: number;
  enteredWeightUnit?: WeightUnit;
  estimatedWeightKg: number;
  deliveryMode: DeliveryMode;
  pickupAddress?: string;
  pickupCity?: string;
  pickupDistrict?: string;
  pickupState?: string;
  pickupPostalCode?: string;
  pickupLat?: number;
  pickupLng?: number;
  preferredPickupAt?: string;
  recyclingCenterId?: string;
  isCleanSegregated?: boolean;
  files?: Express.Multer.File[];
  aiOverrideCategory?: string;
  aiCorrectionNotes?: string;
}

export const wasteService = {
  async registerWaste(input: RegisterWasteInput) {
    if (input.estimatedWeightKg <= 0) {
      throw new BadRequestError('Estimated weight must be greater than 0 kg');
    }

    if (input.deliveryMode === 'PICKUP' && !input.pickupAddress) {
      throw new BadRequestError('Pickup address is required when deliveryMode is PICKUP');
    }

    // 1. Upload images & compute hashes
    const uploadedImages: StoredImageResult[] = [];
    let aiResult: AIClassificationResult | null = null;

    if (input.files && input.files.length > 0) {
      for (let i = 0; i < input.files.length; i++) {
        const file = input.files[i];
        const stored = await storageService.uploadImage(file.buffer, file.mimetype, 'ecotrace/waste');
        uploadedImages.push(stored);
        if (i === 0) {
          aiResult = await aiService.classifyImage(file.buffer, file.mimetype);
        }
      }
    }

    const resolvedCategory = (
      input.aiOverrideCategory ||
      input.plasticCode ||
      aiResult?.predictedCategory ||
      'OTHER'
    ).toUpperCase();

    const plasticType = await prisma.plasticType.findFirst({
      where: { code: resolvedCategory === 'NON_PLASTIC' ? 'OTHER' : resolvedCategory },
    });

    // 2. Fraud check: duplicate image hashes or unusually high weight
    const duplicateHashes = uploadedImages.length
      ? await prisma.wasteImage.findMany({
          where: { imageHash: { in: uploadedImages.map((img) => img.imageHash) } },
          select: { id: true, wasteBatchId: true },
        })
      : [];

    const anomalies: string[] = [];
    let riskScore = 0;
    if (duplicateHashes.length > 0) {
      anomalies.push('DUPLICATE_IMAGE_HASH');
      riskScore += 45;
    }
    if (input.estimatedWeightKg > env.MAX_CLAIM_WEIGHT_KG) {
      anomalies.push('UNUSUALLY_HIGH_WEIGHT_CLAIM');
      riskScore += 35;
    }

    const requiresManualReview = riskScore >= 50 || Boolean(aiResult?.isNonPlastic);

    // 3. Determine initial status
    let initialStatus: WasteBatchStatus = 'REGISTERED';
    if (requiresManualReview) {
      initialStatus = 'MANUAL_REVIEW';
    } else if (input.deliveryMode === 'PICKUP') {
      initialStatus = 'PICKUP_REQUESTED';
    } else {
      initialStatus = 'CLASSIFIED';
    }

    // 4. Atomic transaction to create batch, QR, images, AI prediction, pickup request, tracking history
    const batch = await prisma.$transaction(async (tx) => {
      const count = await tx.wasteBatch.count();
      const batchNumber = generateBatchNumber(count + 1);
      const qr = await generateWasteQR(batchNumber);

      const created = await tx.wasteBatch.create({
        data: {
          batchNumber,
          contributorId: input.contributorId,
          plasticTypeId: plasticType?.id,
          recyclingCenterId: input.recyclingCenterId,
          deliveryMode: input.deliveryMode,
          wasteDomain:
            input.wasteDomain ||
            (aiResult?.wasteDomain === 'ELECTRONIC' || aiResult?.wasteDomain === 'BATTERY'
              ? aiResult.wasteDomain
              : 'PLASTIC'),
          ewasteCategory: input.ewasteCategory || aiResult?.ewasteCategory || undefined,
          status: initialStatus,
          title: input.title || `${resolvedCategory} Plastic Batch`,
          description: input.description,
          itemCount: input.itemCount,
          enteredWeightValue:
            input.enteredWeightValue !== undefined
              ? new Prisma.Decimal(input.enteredWeightValue)
              : new Prisma.Decimal(input.estimatedWeightKg),
          enteredWeightUnit: input.enteredWeightUnit || 'kg',
          estimatedWeightKg: new Prisma.Decimal(input.estimatedWeightKg),
          isCleanSegregated: Boolean(input.isCleanSegregated),
          segregationQuality: input.isCleanSegregated ? 'CLEAN' : 'MODERATE',
          pickupAddress: input.pickupAddress,
          pickupCity: input.pickupCity,
          pickupDistrict: input.pickupDistrict,
          pickupState: input.pickupState,
          pickupPostalCode: input.pickupPostalCode,
          pickupLat: input.pickupLat !== undefined ? new Prisma.Decimal(input.pickupLat) : undefined,
          pickupLng: input.pickupLng !== undefined ? new Prisma.Decimal(input.pickupLng) : undefined,
          preferredPickupAt: input.preferredPickupAt ? new Date(input.preferredPickupAt) : undefined,
          fraudRiskScore: riskScore,
          requiresManualReview,
          qrCode: {
            create: {
              qrToken: qr.qrToken,
              qrDataUrl: qr.qrDataUrl,
            },
          },
          trackingHistory: {
            create: [
              {
                previousStatus: null,
                newStatus: 'REGISTERED',
                actorId: input.contributorId,
                location: input.pickupCity || 'Contributor Portal',
                remarks: 'Waste batch registered with Digital Waste Passport.',
              },
              {
                previousStatus: 'REGISTERED' as WasteBatchStatus,
                newStatus: initialStatus,
                actorId: input.contributorId,
                location: input.pickupCity || 'Contributor Portal',
                remarks: requiresManualReview
                  ? 'Flagged for manual review due to AI/fraud check.'
                  : input.deliveryMode === 'PICKUP'
                    ? 'Pickup requested by contributor.'
                    : 'Classified for self-delivery.',
              },
            ],
          },
        },
        include: {
          plasticType: true,
          qrCode: true,
          trackingHistory: { orderBy: { createdAt: 'asc' } },
        },
      });

      if (uploadedImages.length > 0) {
        await tx.wasteImage.createMany({
          data: uploadedImages.map((img) => ({
            wasteBatchId: created.id,
            imageUrl: img.imageUrl,
            publicId: img.publicId,
            imageHash: img.imageHash,
            mimeType: img.mimeType,
            sizeBytes: img.sizeBytes,
            purpose: 'REGISTRATION',
          })),
        });
      }

      if (aiResult) {
        await tx.aIPrediction.create({
          data: {
            wasteBatchId: created.id,
            provider: aiResult.provider,
            modelName: aiResult.modelName,
            predictedCategory: aiResult.predictedCategory,
            confidenceScore:
              aiResult.confidenceScore !== null
                ? new Prisma.Decimal(aiResult.confidenceScore)
                : null,
            alternativeCategories: aiResult.alternativeCategories,
            detectedObjects: aiResult.detectedObjects,
            contaminationIndicators: aiResult.contaminationIndicators,
            mixedMaterialIndicators: aiResult.mixedMaterialIndicators,
            imageQualityAssessment: aiResult.imageQualityAssessment,
            recyclingRecommendations: aiResult.recyclingRecommendations,
            manualVerificationReq: aiResult.manualVerificationReq,
            isNonPlastic: aiResult.isNonPlastic,
            isMixedPlastic: aiResult.isMixedPlastic,
            latencyMs: aiResult.latencyMs,
            userConfirmedCategory: resolvedCategory,
            correctedById: input.aiOverrideCategory ? input.contributorId : undefined,
            correctionNotes: input.aiCorrectionNotes,
          },
        });
      }

      if (input.deliveryMode === 'PICKUP') {
        const collectionOtp = String(Math.floor(100000 + Math.random() * 900000));
        await tx.pickupRequest.create({
          data: {
            wasteBatchId: created.id,
            status: 'REQUESTED',
            address: input.pickupAddress!,
            city: input.pickupCity,
            district: input.pickupDistrict,
            state: input.pickupState,
            postalCode: input.pickupPostalCode,
            latitude: input.pickupLat !== undefined ? new Prisma.Decimal(input.pickupLat) : undefined,
            longitude: input.pickupLng !== undefined ? new Prisma.Decimal(input.pickupLng) : undefined,
            collectionOtp,
            preferredDate: input.preferredPickupAt
              ? new Date(input.preferredPickupAt)
              : new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      }

      if (anomalies.length > 0) {
        await tx.fraudAlert.create({
          data: {
            wasteBatchId: created.id,
            userId: input.contributorId,
            riskScore,
            severity: riskScore >= 70 ? 'HIGH' : 'MEDIUM',
            status: 'OPEN',
            anomalies,
            explanation: `Automated risk screening detected: ${anomalies.join(', ')}.`,
            recommendedAction: 'Manual administrator verification required before reward eligibility.',
          },
        });
      }

      const notif = await tx.notification.create({
        data: {
          userId: input.contributorId,
          type: 'WASTE_REGISTERED',
          title: 'Waste Batch Registered',
          message: `Batch ${created.batchNumber} (${input.estimatedWeightKg} kg) has been registered.`,
          link: `/contributor/track/${created.batchNumber}`,
        },
      });

      emitUserNotification(input.contributorId, notif as unknown as Record<string, unknown>);
      return created;
    }, { maxWait: 10000, timeout: 20000 });

    emitBatchUpdate(batch.id, batch.contributorId, {
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      status: batch.status,
    });

    return { batch, aiResult };
  },

  async getPublicTracking(identifier: string) {
    const batch = await prisma.wasteBatch.findFirst({
      where: {
        deletedAt: null,
        OR: [{ batchNumber: identifier }, { qrCode: { qrToken: identifier } }],
      },
      select: {
        id: true,
        batchNumber: true,
        status: true,
        deliveryMode: true,
        estimatedWeightKg: true,
        collectedWeightKg: true,
        receivedWeightKg: true,
        recycledWeightKg: true,
        rejectedWeightKg: true,
        processingLossKg: true,
        createdAt: true,
        updatedAt: true,
        plasticType: { select: { code: true, name: true, resinCode: true } },
        recyclingCenter: { select: { centerName: true, city: true, state: true } },
        trackingHistory: {
          orderBy: { createdAt: 'asc' },
          select: {
            id: true,
            previousStatus: true,
            newStatus: true,
            location: true,
            remarks: true,
            createdAt: true,
          },
        },
        certificates: {
          select: { certificateNumber: true, issuedAt: true, recycledWeightKg: true },
        },
      },
    });

    if (!batch) {
      throw new NotFoundError('Waste batch not found');
    }

    return batch;
  },

  async getBatchDetail(batchIdOrNumber: string, actor: { userId: string; role: Role }) {
    const batch = await prisma.wasteBatch.findFirst({
      where: {
        deletedAt: null,
        OR: [{ id: batchIdOrNumber }, { batchNumber: batchIdOrNumber }],
      },
      include: {
        contributor: { select: { id: true, fullName: true, email: true } },
        plasticType: true,
        recyclingCenter: { select: { id: true, centerName: true, city: true, address: true } },
        images: true,
        aiPredictions: { orderBy: { createdAt: 'desc' } },
        qrCode: true,
        pickupRequest: {
          include: {
            assignments: {
              include: {
                collector: {
                  include: { user: { select: { fullName: true, phone: true } } },
                },
              },
            },
          },
        },
        collectionRecord: true,
        deliveryRecord: true,
        recyclingRecords: true,
        trackingHistory: {
          orderBy: { createdAt: 'asc' },
          include: { actor: { select: { fullName: true, role: true } } },
        },
        rewardTransactions: true,
        environmentalImpacts: true,
        fraudAlerts: true,
        certificates: true,
      },
    });

    if (!batch) throw new NotFoundError('Waste batch not found');

    if (actor.role === 'CONTRIBUTOR' && batch.contributorId !== actor.userId) {
      throw new ForbiddenError('You can only view your own waste batches');
    }

    const [regenerationProcesses, regenInputs] = await Promise.all([
      prisma.recyclingProcess.findMany({
        where: { wasteBatchId: batch.id },
        orderBy: { recordedAt: 'asc' },
      }),
      prisma.recycledMaterialBatchInput.findMany({
        where: { wasteBatchId: batch.id },
        include: {
          recycledMaterialBatch: {
            include: { dispatches: true },
          },
        },
      }),
    ]);

    return {
      ...batch,
      regenerationProcesses,
      recycledMaterialOutputs: regenInputs.map((r) => ({
        contributedWeightKg: r.contributedWeightKg,
        ...r.recycledMaterialBatch,
      })),
    };
  },

  async transitionStatus(params: {
    batchId: string;
    newStatus: WasteBatchStatus;
    actorId: string;
    actorRole: Role;
    location?: string;
    remarks?: string;
    evidenceUrls?: string[];
  }) {
    const batch = await prisma.wasteBatch.findUnique({ where: { id: params.batchId } });
    if (!batch || batch.deletedAt) throw new NotFoundError('Waste batch not found');

    validateStateTransition(batch.status, params.newStatus, params.actorRole, batch.deliveryMode);

    const updated = await prisma.$transaction(async (tx) => {
      const b = await tx.wasteBatch.update({
        where: { id: batch.id },
        data: { status: params.newStatus },
      });

      await tx.trackingHistory.create({
        data: {
          wasteBatchId: batch.id,
          previousStatus: batch.status,
          newStatus: params.newStatus,
          actorId: params.actorId,
          location: params.location,
          remarks: params.remarks,
          evidenceUrls: params.evidenceUrls || [],
        },
      });

      return b;
    });

    emitBatchUpdate(batch.id, batch.contributorId, {
      batchId: batch.id,
      batchNumber: batch.batchNumber,
      status: updated.status,
    });

    return updated;
  },
};
