import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Prisma } from '@prisma/client';
import { authenticate, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';

const router = Router();

// List active challenges
router.get('/', async (_req: Request, res: Response) => {
  const challenges = await prisma.recyclingChallenge.findMany({
    where: { deletedAt: null, isActive: true },
    include: {
      organization: { select: { id: true, name: true, type: true } },
      _count: { select: { participants: true } },
    },
    orderBy: { startDate: 'desc' },
  });
  return sendSuccess(res, challenges);
});

// Admin: Create challenge
router.post(
  '/',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      title: z.string().min(3).max(150),
      description: z.string().min(5),
      organizationId: z.string().uuid().optional(),
      startDate: z.string(),
      endDate: z.string(),
      targetWeightKg: z.coerce.number().positive(),
      bonusPoints: z.coerce.number().min(0).default(0),
      badgeName: z.string().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const challenge = await prisma.recyclingChallenge.create({
      data: {
        title: req.body.title,
        description: req.body.description,
        organizationId: req.body.organizationId,
        startDate: new Date(req.body.startDate),
        endDate: new Date(req.body.endDate),
        targetWeightKg: new Prisma.Decimal(req.body.targetWeightKg),
        bonusPoints: new Prisma.Decimal(req.body.bonusPoints),
        badgeName: req.body.badgeName,
      },
    });
    return sendSuccess(res, challenge, 'Challenge created', 201);
  }
);

// Join challenge
router.post('/:id/join', authenticate, async (req: Request, res: Response) => {
  const participant = await prisma.challengeParticipant.upsert({
    where: {
      challengeId_userId: {
        challengeId: String(req.params.id),
        userId: req.user!.userId,
      },
    },
    update: {},
    create: {
      challengeId: String(req.params.id),
      userId: req.user!.userId,
    },
  });
  return sendSuccess(res, participant, 'Joined challenge', 201);
});

// Verified Contributors Leaderboard
router.get('/leaderboard', async (_req: Request, res: Response) => {
  const grouped = await prisma.wasteBatch.groupBy({
    by: ['contributorId'],
    where: {
      deletedAt: null,
      status: { in: ['RECYCLED', 'REWARD_CREDITED'] },
      recycledWeightKg: { gt: 0 },
    },
    _sum: { recycledWeightKg: true },
    _count: true,
    orderBy: { _sum: { recycledWeightKg: 'desc' } },
    take: 25,
  });

  const userIds = grouped.map((g) => g.contributorId);
  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: {
      id: true,
      fullName: true,
      department: true,
      organization: { select: { name: true, type: true } },
    },
  });

  const leaderboard = grouped.map((g, idx) => {
    const u = users.find((x) => x.id === g.contributorId);
    return {
      rank: idx + 1,
      userId: g.contributorId,
      fullName: u?.fullName || 'Contributor',
      department: u?.department || null,
      organizationName: u?.organization?.name || null,
      verifiedRecycledKg: Number(g._sum.recycledWeightKg || 0),
      batchesCount: g._count,
    };
  });

  return sendSuccess(res, leaderboard);
});

export default router;
