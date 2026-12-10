import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PickupStatus } from '@prisma/client';
import { authenticate, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';
import { NotFoundError } from '../../utils/errors';

const router = Router();

router.get('/', authenticate, async (req: Request, res: Response) => {
  const status = typeof req.query.status === 'string' ? (req.query.status as PickupStatus) : undefined;
  const where = {
    ...(status ? { status } : {}),
    ...(req.user!.role === 'CONTRIBUTOR'
      ? { wasteBatch: { contributorId: req.user!.userId } }
      : {}),
  };

  const pickups = await prisma.pickupRequest.findMany({
    where,
    orderBy: { preferredDate: 'asc' },
    take: 100,
    include: {
      wasteBatch: {
        select: {
          id: true,
          batchNumber: true,
          estimatedWeightKg: true,
          status: true,
          plasticType: { select: { code: true, name: true } },
          contributor: { select: { fullName: true } },
        },
      },
      assignments: {
        include: {
          collector: { include: { user: { select: { fullName: true, phone: true } } } },
        },
      },
    },
  });

  return sendSuccess(res, pickups);
});

router.patch(
  '/:id/reschedule',
  authenticate,
  validate({
    body: z.object({
      preferredDate: z.string(),
      notes: z.string().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const pickup = await prisma.pickupRequest.findUnique({ where: { id: String(req.params.id) } });
    if (!pickup) throw new NotFoundError('Pickup request not found');

    const updated = await prisma.pickupRequest.update({
      where: { id: pickup.id },
      data: {
        preferredDate: new Date(req.body.preferredDate),
        rescheduleCount: { increment: 1 },
        notes: req.body.notes ?? pickup.notes,
        status: 'REQUESTED',
      },
    });
    return sendSuccess(res, updated, 'Pickup rescheduled');
  }
);

router.post(
  '/:id/fail',
  authenticate,
  requireRole('COLLECTOR', 'ADMIN'),
  validate({ body: z.object({ reason: z.string().min(3) }) }),
  async (req: Request, res: Response) => {
    const pickup = await prisma.pickupRequest.findUnique({
      where: { id: String(req.params.id) },
      include: { wasteBatch: true },
    });
    if (!pickup) throw new NotFoundError('Pickup request not found');

    await prisma.$transaction([
      prisma.pickupRequest.update({
        where: { id: pickup.id },
        data: { status: 'FAILED', failureReason: req.body.reason },
      }),
      prisma.wasteBatch.update({
        where: { id: pickup.wasteBatchId },
        data: { status: 'PICKUP_FAILED' },
      }),
      prisma.trackingHistory.create({
        data: {
          wasteBatchId: pickup.wasteBatchId,
          previousStatus: pickup.wasteBatch.status,
          newStatus: 'PICKUP_FAILED',
          actorId: req.user!.userId,
          remarks: `Pickup failed: ${req.body.reason}`,
        },
      }),
    ]);

    return sendSuccess(res, { failed: true }, 'Pickup failure recorded');
  }
);

export default router;
