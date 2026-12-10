import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, requireApprovedOperational, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { recyclingService } from './recycling.service';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';
import { NotFoundError } from '../../utils/errors';

const router = Router();

// Public/Authenticated Recycling Center Locator
router.get('/centers', async (req: Request, res: Response) => {
  const centers = await recyclingService.listCenters({
    city: typeof req.query.city === 'string' ? req.query.city : undefined,
    plastic: typeof req.query.plastic === 'string' ? req.query.plastic : undefined,
    approvedOnly: req.query.includeUnapproved === 'true' ? false : true,
  });
  return sendSuccess(res, centers);
});

// Recycling Center Dashboard
router.get(
  '/dashboard',
  authenticate,
  requireRole('RECYCLING_CENTER'),
  async (req: Request, res: Response) => {
    const center = await prisma.recyclingCenter.findUnique({
      where: { userId: req.user!.userId },
      include: {
        inventories: { include: { plasticType: true } },
        recyclingRecords: {
          take: 25,
          orderBy: { completedAt: 'desc' },
          include: { wasteBatch: { select: { batchNumber: true, status: true } } },
        },
        assignedBatches: {
          where: { deletedAt: null },
          orderBy: { updatedAt: 'desc' },
          take: 50,
          include: {
            plasticType: true,
            contributor: { select: { fullName: true } },
          },
        },
      },
    });
    if (!center) throw new NotFoundError('Recycling center profile not found');
    return sendSuccess(res, center);
  }
);

// Step 1-6: Receive incoming waste batch
router.post(
  '/receive/:batchId',
  authenticate,
  requireRole('RECYCLING_CENTER'),
  requireApprovedOperational,
  validate({
    body: z.object({
      receivedWeightKg: z.coerce.number().positive(),
      confirmedCategory: z.string().optional(),
      contaminationNotes: z.string().optional(),
      accept: z.boolean().default(true),
    }),
  }),
  async (req: Request, res: Response) => {
    const batch = await recyclingService.receiveBatch({
      batchId: req.params.batchId,
      centerUserId: req.user!.userId,
      ...req.body,
    });
    return sendSuccess(res, batch, 'Batch receipt recorded');
  }
);

// Step 7-14: Verify recycling + Mass Balance + Rewards + Impact + Certificate
router.post(
  '/verify/:batchId',
  authenticate,
  requireRole('RECYCLING_CENTER'),
  requireApprovedOperational,
  validate({
    body: z.object({
      confirmedCategory: z.string().min(2),
      recycledWeightKg: z.coerce.number().min(0),
      rejectedWeightKg: z.coerce.number().min(0).default(0),
      processingLossKg: z.coerce.number().min(0).default(0),
      contaminationNotes: z.string().optional(),
      discrepancyReason: z.string().optional(),
      evidenceUrls: z.array(z.string()).optional(),
      recyclingMethod: z.string().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const result = await recyclingService.verifyRecycling({
      batchId: req.params.batchId,
      centerUserId: req.user!.userId,
      ...req.body,
    });
    return sendSuccess(res, result, 'Recycling verified and mass balance reconciled', 201);
  }
);

export default router;
