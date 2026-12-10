import { Router, Request, Response } from 'express';
import { authenticate, requireRole } from '../../middleware/auth';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';

const router = Router();

// Public platform statistics for Landing Page (fetched from PostgreSQL)
router.get('/public', async (_req: Request, res: Response) => {
  const [
    totalBatches,
    recycledAgg,
    impactAgg,
    activeCenters,
    activeCollectors,
    contributorsCount,
  ] = await Promise.all([
    prisma.wasteBatch.count({ where: { deletedAt: null } }),
    prisma.wasteBatch.aggregate({
      where: { deletedAt: null },
      _sum: { recycledWeightKg: true, collectedWeightKg: true },
    }),
    prisma.environmentalImpact.aggregate({
      _sum: {
        co2eAvoidedKg: true,
        energySavedKwh: true,
        virginPlasticDisplacedKg: true,
        landfillDivertedKg: true,
      },
    }),
    prisma.recyclingCenter.count({ where: { isApproved: true, isOperational: true, deletedAt: null } }),
    prisma.collector.count({ where: { isApproved: true, deletedAt: null } }),
    prisma.user.count({ where: { role: 'CONTRIBUTOR', deletedAt: null } }),
  ]);

  return sendSuccess(res, {
    totalBatches,
    totalRecycledKg: Number(recycledAgg._sum.recycledWeightKg || 0),
    totalCollectedKg: Number(recycledAgg._sum.collectedWeightKg || 0),
    co2eAvoidedKg: Number(impactAgg._sum.co2eAvoidedKg || 0),
    energySavedKwh: Number(impactAgg._sum.energySavedKwh || 0),
    virginPlasticDisplacedKg: Number(impactAgg._sum.virginPlasticDisplacedKg || 0),
    landfillDivertedKg: Number(impactAgg._sum.landfillDivertedKg || 0),
    activeCenters,
    activeCollectors,
    contributorsCount,
  });
});

// Aggregated waste hotspots (non-sensitive city-level aggregation for public heatmap)
router.get('/hotspots', async (_req: Request, res: Response) => {
  const batches = await prisma.wasteBatch.findMany({
    where: { deletedAt: null, pickupLat: { not: null }, pickupLng: { not: null } },
    select: {
      pickupCity: true,
      pickupLat: true,
      pickupLng: true,
      estimatedWeightKg: true,
    },
    take: 500,
  });

  // Aggregate to rounded 2-decimal grid cells (~1.1 km) to protect exact contributor addresses
  const grid = new Map<string, { lat: number; lng: number; city: string; totalKg: number; count: number }>();
  for (const b of batches) {
    const lat = Number(Number(b.pickupLat).toFixed(2));
    const lng = Number(Number(b.pickupLng).toFixed(2));
    const key = `${lat},${lng}`;
    const existing = grid.get(key) || {
      lat,
      lng,
      city: b.pickupCity || 'Aggregated Zone',
      totalKg: 0,
      count: 0,
    };
    existing.totalKg = Number((existing.totalKg + Number(b.estimatedWeightKg)).toFixed(2));
    existing.count += 1;
    grid.set(key, existing);
  }

  return sendSuccess(res, Array.from(grid.values()));
});

// Contributor Dashboard Summary
router.get('/contributor', authenticate, async (req: Request, res: Response) => {
  const userId = req.user!.userId;
  const [batches, wallet, impacts, recentActivity] = await Promise.all([
    prisma.wasteBatch.findMany({
      where: { contributorId: userId, deletedAt: null },
      select: {
        status: true,
        estimatedWeightKg: true,
        collectedWeightKg: true,
        recycledWeightKg: true,
        plasticType: { select: { code: true } },
        createdAt: true,
      },
    }),
    prisma.rewardWallet.findUnique({ where: { userId } }),
    prisma.environmentalImpact.aggregate({
      where: { wasteBatch: { contributorId: userId } },
      _sum: {
        co2eAvoidedKg: true,
        energySavedKwh: true,
        virginPlasticDisplacedKg: true,
        landfillDivertedKg: true,
      },
    }),
    prisma.wasteBatch.findMany({
      where: { contributorId: userId, deletedAt: null },
      orderBy: { updatedAt: 'desc' },
      take: 6,
      include: { plasticType: { select: { code: true, name: true } } },
    }),
  ]);

  let totalEstimatedKg = 0;
  let totalVerifiedKg = 0;
  let totalRecycledKg = 0;
  let pendingPickups = 0;
  let completedPickups = 0;

  for (const b of batches) {
    totalEstimatedKg += Number(b.estimatedWeightKg);
    totalVerifiedKg += Number(b.collectedWeightKg || 0);
    totalRecycledKg += Number(b.recycledWeightKg || 0);
    if (['PICKUP_REQUESTED', 'COLLECTOR_ASSIGNED', 'PICKUP_SCHEDULED'].includes(b.status)) {
      pendingPickups += 1;
    }
    if (['COLLECTED', 'IN_TRANSIT', 'RECEIVED', 'PROCESSING', 'RECYCLED', 'REWARD_CREDITED'].includes(b.status)) {
      completedPickups += 1;
    }
  }

  return sendSuccess(res, {
    totalBatches: batches.length,
    totalEstimatedKg: Number(totalEstimatedKg.toFixed(2)),
    totalVerifiedKg: Number(totalVerifiedKg.toFixed(2)),
    totalRecycledKg: Number(totalRecycledKg.toFixed(2)),
    pendingPickups,
    completedPickups,
    rewardPointsBalance: Number(wallet?.balancePoints || 0),
    environmentalImpact: {
      co2eAvoidedKg: Number(impacts._sum.co2eAvoidedKg || 0),
      energySavedKwh: Number(impacts._sum.energySavedKwh || 0),
      virginPlasticDisplacedKg: Number(impacts._sum.virginPlasticDisplacedKg || 0),
      landfillDivertedKg: Number(impacts._sum.landfillDivertedKg || 0),
    },
    recentActivity,
  });
});

// Admin Comprehensive Dashboard Stats
router.get(
  '/admin',
  authenticate,
  requireRole('ADMIN'),
  async (_req: Request, res: Response) => {
    const [
      totalUsers,
      activeCollectors,
      verifiedCenters,
      pendingCollectors,
      pendingCenters,
      pendingPickups,
      openFraudAlerts,
      batchAgg,
      rewardAgg,
      impactAgg,
      byCategory,
    ] = await Promise.all([
      prisma.user.count({ where: { deletedAt: null } }),
      prisma.collector.count({ where: { isApproved: true, deletedAt: null } }),
      prisma.recyclingCenter.count({ where: { isApproved: true, deletedAt: null } }),
      prisma.collector.count({ where: { isApproved: false, deletedAt: null } }),
      prisma.recyclingCenter.count({ where: { isApproved: false, deletedAt: null } }),
      prisma.pickupRequest.count({ where: { status: { in: ['REQUESTED', 'ASSIGNED', 'SCHEDULED'] } } }),
      prisma.fraudAlert.count({ where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } } }),
      prisma.wasteBatch.aggregate({
        where: { deletedAt: null },
        _sum: {
          estimatedWeightKg: true,
          collectedWeightKg: true,
          receivedWeightKg: true,
          recycledWeightKg: true,
        },
      }),
      prisma.rewardTransaction.aggregate({
        where: { points: { gt: 0 } },
        _sum: { points: true },
      }),
      prisma.environmentalImpact.aggregate({
        _sum: { co2eAvoidedKg: true, energySavedKwh: true, landfillDivertedKg: true },
      }),
      prisma.wasteBatch.groupBy({
        by: ['plasticTypeId'],
        where: { deletedAt: null },
        _sum: { recycledWeightKg: true, estimatedWeightKg: true },
        _count: true,
      }),
    ]);

    const plasticTypes = await prisma.plasticType.findMany();
    const categoryDistribution = byCategory.map((item) => {
      const pt = plasticTypes.find((p) => p.id === item.plasticTypeId);
      return {
        code: pt?.code || 'UNCLASSIFIED',
        name: pt?.name || 'Unclassified',
        count: item._count,
        estimatedKg: Number(item._sum.estimatedWeightKg || 0),
        recycledKg: Number(item._sum.recycledWeightKg || 0),
      };
    });

    const receivedKg = Number(batchAgg._sum.receivedWeightKg || 0);
    const recycledKg = Number(batchAgg._sum.recycledWeightKg || 0);
    const recyclingEfficiencyPct =
      receivedKg > 0 ? Number(((recycledKg / receivedKg) * 100).toFixed(2)) : 0;

    return sendSuccess(res, {
      totalUsers,
      activeCollectors,
      verifiedCenters,
      pendingApprovals: pendingCollectors + pendingCenters,
      pendingPickups,
      openFraudAlerts,
      totalRegisteredKg: Number(batchAgg._sum.estimatedWeightKg || 0),
      totalCollectedKg: Number(batchAgg._sum.collectedWeightKg || 0),
      totalRecycledKg: recycledKg,
      recyclingEfficiencyPct,
      rewardPointsIssued: Number(rewardAgg._sum.points || 0),
      environmentalImpact: {
        co2eAvoidedKg: Number(impactAgg._sum.co2eAvoidedKg || 0),
        energySavedKwh: Number(impactAgg._sum.energySavedKwh || 0),
        landfillDivertedKg: Number(impactAgg._sum.landfillDivertedKg || 0),
      },
      categoryDistribution,
    });
  }
);

// Environmental Factors Table
router.get('/environmental-factors', async (_req: Request, res: Response) => {
  const factors = await prisma.environmentalFactor.findMany({
    where: { isActive: true },
    include: { plasticType: { select: { code: true, name: true } } },
    orderBy: [{ plasticType: { resinCode: 'asc' } }, { metricType: 'asc' }],
  });
  return sendSuccess(res, factors);
});

export default router;
