import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, requireApprovedOperational, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { collectorsService } from './collectors.service';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';
import { NotFoundError } from '../../utils/errors';

const router = Router();

// Admin: List all collectors
router.get('/', authenticate, requireRole('ADMIN'), async (_req: Request, res: Response) => {
  const collectors = await prisma.collector.findMany({
    where: { deletedAt: null },
    include: { user: { select: { id: true, fullName: true, email: true, phone: true, status: true } } },
    orderBy: { createdAt: 'desc' },
  });
  return sendSuccess(res, collectors);
});

// Admin: Smart collector recommendations for a pickup request
router.get(
  '/recommend/:pickupRequestId',
  authenticate,
  requireRole('ADMIN'),
  async (req: Request, res: Response) => {
    const recommendations = await collectorsService.recommendCollectors(String(req.params.pickupRequestId));
    return sendSuccess(res, recommendations);
  }
);

// Admin: Assign collector to pickup request
router.post(
  '/assign',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      pickupRequestId: z.string().uuid(),
      collectorId: z.string().uuid(),
      isManualOverride: z.boolean().optional(),
      scheduledDate: z.string().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const assignment = await collectorsService.assignCollector({
      ...req.body,
      assignedById: req.user!.userId,
    });
    return sendSuccess(res, assignment, 'Collector assigned', 201);
  }
);

// Collector: Dashboard stats & assigned pickups
router.get(
  '/dashboard',
  authenticate,
  requireRole('COLLECTOR'),
  async (req: Request, res: Response) => {
    const collector = await prisma.collector.findUnique({
      where: { userId: req.user!.userId },
      include: {
        assignments: {
          orderBy: { createdAt: 'desc' },
          include: {
            pickupRequest: {
              include: {
                wasteBatch: {
                  include: {
                    plasticType: true,
                    qrCode: { select: { qrToken: true } },
                    contributor: { select: { fullName: true, phone: true } },
                  },
                },
              },
            },
          },
        },
        collections: {
          orderBy: { collectedAt: 'desc' },
          take: 20,
          include: { wasteBatch: { select: { batchNumber: true, status: true } } },
        },
      },
    });
    if (!collector) throw new NotFoundError('Collector profile not found');
    return sendSuccess(res, collector);
  }
);

// Collector: Toggle availability
router.patch(
  '/availability',
  authenticate,
  requireRole('COLLECTOR'),
  requireApprovedOperational,
  validate({ body: z.object({ isAvailable: z.boolean() }) }),
  async (req: Request, res: Response) => {
    const updated = await prisma.collector.update({
      where: { userId: req.user!.userId },
      data: { isAvailable: req.body.isAvailable },
    });
    return sendSuccess(res, updated, 'Availability updated');
  }
);

// Collector: Accept or reject assignment
router.post(
  '/assignments/:assignmentId/respond',
  authenticate,
  requireRole('COLLECTOR'),
  requireApprovedOperational,
  validate({
    body: z.object({
      accept: z.boolean(),
      rejectionReason: z.string().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const result = await collectorsService.respondAssignment({
      assignmentId: String(req.params.assignmentId),
      collectorUserId: req.user!.userId,
      accept: req.body.accept,
      rejectionReason: req.body.rejectionReason,
    });
    return sendSuccess(res, result, 'Assignment response recorded');
  }
);

// Collector: Confirm collection (QR scanned + measured weight)
router.post(
  '/collect/:batchId',
  authenticate,
  requireRole('COLLECTOR'),
  requireApprovedOperational,
  validate({
    body: z.object({
      verifiedCategory: z.string().min(2),
      measuredWeightKg: z.coerce.number().positive(),
      gpsLat: z.coerce.number().optional(),
      gpsLng: z.coerce.number().optional(),
      evidenceUrls: z.array(z.string()).optional(),
      notes: z.string().optional(),
      collectionOtp: z.string().length(6).optional(),
      offlineSynced: z.boolean().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const record = await collectorsService.confirmCollection({
      batchId: String(req.params.batchId),
      collectorUserId: req.user!.userId,
      ...req.body,
    });
    return sendSuccess(res, record, 'Collection verified and recorded', 201);
  }
);

// Collector: Dispatch collected batch to recycling center
router.post(
  '/dispatch/:batchId',
  authenticate,
  requireRole('COLLECTOR'),
  requireApprovedOperational,
  validate({
    body: z.object({
      recyclingCenterId: z.string().uuid(),
      notes: z.string().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const delivery = await collectorsService.dispatchToCenter({
      batchId: String(req.params.batchId),
      collectorUserId: req.user!.userId,
      ...req.body,
    });
    return sendSuccess(res, delivery, 'Batch marked as IN_TRANSIT to recycling center');
  }
);

export default router;
