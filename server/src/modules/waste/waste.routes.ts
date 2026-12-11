import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { WasteBatchStatus } from '@prisma/client';
import { authenticate, requireRole } from '../../middleware/auth';
import { uploadImages } from '../../middleware/upload';
import { storageService } from '../../services/storage.service';
import { validate } from '../../middleware/validate';
import { imageUploadLimiter, publicTrackLimiter } from '../../middleware/rateLimiter';
import { wasteService } from './waste.service';
import { prisma } from '../../config/prisma';
import { parsePagination, sendSuccess } from '../../utils/response';
import { normalizeWeightToKg, WeightUnit } from '../../utils/weight';
import { NotFoundError } from '../../utils/errors';

const router = Router();

// Upload evidence images to Cloudinary (for Collectors & Recycling Centers)
router.post(
  '/upload-evidence',
  authenticate,
  requireRole('COLLECTOR', 'RECYCLING_CENTER', 'ADMIN'),
  imageUploadLimiter,
  uploadImages.array('images', 5),
  async (req: Request, res: Response) => {
    const files = (req.files as Express.Multer.File[]) || [];
    const uploaded = [];
    for (const f of files) {
      uploaded.push(await storageService.uploadImage(f.buffer, f.mimetype, 'ecotrace/evidence'));
    }
    return sendSuccess(res, uploaded, 'Evidence uploaded', 201);
  }
);

// Public non-sensitive digital waste passport tracking
router.get('/public/:identifier', publicTrackLimiter, async (req: Request, res: Response) => {
  const batch = await wasteService.getPublicTracking(String(req.params.identifier));
  return sendSuccess(res, batch, 'Waste passport retrieved');
});

// Contributor: Register new waste batch (supports multipart images + JSON fields)
router.post(
  '/',
  authenticate,
  requireRole('CONTRIBUTOR', 'ADMIN'),
  imageUploadLimiter,
  uploadImages.array('images', 5),
  async (req: Request, res: Response) => {
    const bodySchema = z.object({
      plasticCode: z.string().optional(),
      wasteDomain: z.enum(['PLASTIC', 'ELECTRONIC', 'BATTERY', 'MIXED']).optional(),
      ewasteCategory: z.string().max(60).optional(),
      title: z.string().max(160).optional(),
      description: z.string().max(1000).optional(),
      itemCount: z.coerce.number().int().positive().optional(),
      enteredWeightValue: z.coerce.number().positive().optional(),
      enteredWeightUnit: z.enum(['mg', 'g', 'kg']).default('kg'),
      estimatedWeightKg: z.coerce.number().positive().optional(),
      deliveryMode: z.enum(['PICKUP', 'SELF_DELIVERY']).default('PICKUP'),
      pickupAddress: z.string().max(300).optional(),
      pickupCity: z.string().max(100).optional(),
      pickupDistrict: z.string().max(100).optional(),
      pickupState: z.string().max(100).optional(),
      pickupPostalCode: z.string().max(20).optional(),
      pickupLat: z.coerce.number().optional(),
      pickupLng: z.coerce.number().optional(),
      preferredPickupAt: z.string().optional(),
      recyclingCenterId: z.string().uuid().optional(),
      isCleanSegregated: z
        .union([z.boolean(), z.string()])
        .transform((v) => v === true || v === 'true')
        .optional(),
      aiOverrideCategory: z.string().optional(),
      aiCorrectionNotes: z.string().optional(),
    });

    const parsed = await bodySchema.parseAsync(req.body);
    const files = (req.files as Express.Multer.File[]) || [];
    const normalizedKg =
      parsed.enteredWeightValue !== undefined
        ? normalizeWeightToKg(parsed.enteredWeightValue, parsed.enteredWeightUnit as WeightUnit)
        : normalizeWeightToKg(parsed.estimatedWeightKg || 0, 'kg');

    const result = await wasteService.registerWaste({
      contributorId: req.user!.userId,
      ...parsed,
      estimatedWeightKg: normalizedKg,
      enteredWeightValue: parsed.enteredWeightValue ?? normalizedKg,
      enteredWeightUnit: parsed.enteredWeightUnit as WeightUnit,
      files,
    });

    return sendSuccess(res, result, 'Waste batch registered successfully', 201);
  }
);

// List batches (Contributor sees own; Admin/Collector/Center see filtered)
router.get('/', authenticate, async (req: Request, res: Response) => {
  const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
  const status =
    typeof req.query.status === 'string' ? (req.query.status as WasteBatchStatus) : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

  const where = {
    deletedAt: null,
    ...(req.user!.role === 'CONTRIBUTOR' ? { contributorId: req.user!.userId } : {}),
    ...(status ? { status } : {}),
    ...(search
      ? {
          OR: [
            { batchNumber: { contains: search, mode: 'insensitive' as const } },
            { title: { contains: search, mode: 'insensitive' as const } },
          ],
        }
      : {}),
  };

  const [batches, total] = await Promise.all([
    prisma.wasteBatch.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        plasticType: { select: { code: true, name: true, resinCode: true } },
        qrCode: { select: { qrToken: true, qrDataUrl: true } },
        images: { take: 1, select: { imageUrl: true } },
        contributor: { select: { id: true, fullName: true } },
      },
    }),
    prisma.wasteBatch.count({ where }),
  ]);

  return sendSuccess(res, batches, 'Waste batches retrieved', 200, {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
  });
});

// Scan QR token (for Collector / Recycling Center)
router.post(
  '/scan-qr',
  authenticate,
  requireRole('COLLECTOR', 'RECYCLING_CENTER', 'ADMIN'),
  validate({
    body: z.object({
      qrToken: z.string().min(4),
    }),
  }),
  async (req: Request, res: Response) => {
    let raw = req.body.qrToken.trim();
    // Extract token or batchNumber if a full tracking URL or JSON payload was scanned
    if (raw.startsWith('http://') || raw.startsWith('https://')) {
      try {
        const parsedUrl = new URL(raw);
        const tokenParam = parsedUrl.searchParams.get('t');
        const pathMatch = parsedUrl.pathname.match(/\/track\/([^/]+)/);
        raw = tokenParam || (pathMatch ? decodeURIComponent(pathMatch[1]) : raw);
      } catch {
        // fallback to raw string
      }
    } else if (raw.startsWith('{')) {
      try {
        const parsedJson = JSON.parse(raw);
        raw = parsedJson.token || parsedJson.batchNumber || raw;
      } catch {
        // fallback to raw string
      }
    }

    const token = raw;
    const qr = await prisma.qRCode.findFirst({
      where: {
        OR: [{ qrToken: token }, { wasteBatch: { batchNumber: token } }],
      },
      include: {
        wasteBatch: {
          include: {
            plasticType: true,
            contributor: { select: { id: true, fullName: true } },
            pickupRequest: true,
            collectionRecord: true,
          },
        },
      },
    });

    if (!qr || qr.isRevoked || !qr.wasteBatch) {
      throw new NotFoundError('Invalid or revoked QR code');
    }

    await prisma.qRCode.update({
      where: { id: qr.id },
      data: {
        scanCount: { increment: 1 },
        lastScannedAt: new Date(),
        lastScannedBy: req.user!.userId,
      },
    });

    return sendSuccess(res, qr.wasteBatch, 'QR code verified');
  }
);

// Detailed batch passport (authorized)
router.get('/:id', authenticate, async (req: Request, res: Response) => {
  const batch = await wasteService.getBatchDetail(String(req.params.id), {
    userId: req.user!.userId,
    role: req.user!.role,
  });
  return sendSuccess(res, batch);
});

// Manual status transition (Admin or authorized actor)
router.patch(
  '/:id/status',
  authenticate,
  validate({
    body: z.object({
      status: z.nativeEnum(WasteBatchStatus),
      location: z.string().optional(),
      remarks: z.string().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const updated = await wasteService.transitionStatus({
      batchId: String(req.params.id),
      newStatus: req.body.status,
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      location: req.body.location,
      remarks: req.body.remarks,
    });
    return sendSuccess(res, updated, 'Batch status updated');
  }
);

export default router;
