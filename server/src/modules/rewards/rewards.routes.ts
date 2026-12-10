import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { authenticate, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { rewardsService } from './rewards.service';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';

const router = Router();

router.get('/rules', async (_req: Request, res: Response) => {
  const rules = await prisma.rewardRule.findMany({
    include: { plasticType: true },
    orderBy: { plasticType: { resinCode: 'asc' } },
  });
  return sendSuccess(res, rules);
});

router.patch(
  '/rules/:id',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      pointsPerKg: z.coerce.number().min(0),
      cleanSegregationBonusPct: z.coerce.number().min(0).max(100).optional(),
      isActive: z.boolean().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const updated = await prisma.rewardRule.update({
      where: { id: String(req.params.id) },
      data: {
        pointsPerKg: new Prisma.Decimal(req.body.pointsPerKg),
        ...(req.body.cleanSegregationBonusPct !== undefined
          ? { cleanSegregationBonusPct: new Prisma.Decimal(req.body.cleanSegregationBonusPct) }
          : {}),
        ...(req.body.isActive !== undefined ? { isActive: req.body.isActive } : {}),
        updatedById: req.user!.userId,
      },
      include: { plasticType: true },
    });
    return sendSuccess(res, updated, 'Reward rule updated');
  }
);

router.get('/wallet', authenticate, async (req: Request, res: Response) => {
  const wallet = await rewardsService.getWallet(req.user!.userId);
  return sendSuccess(res, wallet);
});

router.post(
  '/redeem',
  authenticate,
  requireRole('CONTRIBUTOR'),
  validate({
    body: z.object({
      pointsSpent: z.coerce.number().positive(),
      rewardTitle: z.string().min(2).max(120),
    }),
  }),
  async (req: Request, res: Response) => {
    const redemption = await rewardsService.redeemPoints(
      req.user!.userId,
      req.body.pointsSpent,
      req.body.rewardTitle
    );
    return sendSuccess(res, redemption, 'Points redeemed successfully', 201);
  }
);

router.get(
  '/transactions',
  authenticate,
  requireRole('ADMIN'),
  async (_req: Request, res: Response) => {
    const txs = await prisma.rewardTransaction.findMany({
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: {
        wallet: { include: { user: { select: { id: true, fullName: true, email: true } } } },
        wasteBatch: { select: { batchNumber: true } },
      },
    });
    return sendSuccess(res, txs);
  }
);

export default router;
