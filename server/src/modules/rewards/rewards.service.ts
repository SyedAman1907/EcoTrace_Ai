import { Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { generateSecureToken } from '../../utils/crypto';
import { emitUserNotification } from '../../sockets/socket';

export function calculateRewardPoints(params: {
  recycledWeightKg: number;
  pointsPerKg: number;
  isCleanSegregated?: boolean;
  cleanBonusPct?: number;
}): { basePoints: number; bonusPoints: number; totalPoints: number } {
  if (params.recycledWeightKg <= 0 || params.pointsPerKg <= 0) {
    return { basePoints: 0, bonusPoints: 0, totalPoints: 0 };
  }
  const basePoints = Number((params.recycledWeightKg * params.pointsPerKg).toFixed(2));
  const bonusPoints =
    params.isCleanSegregated && params.cleanBonusPct
      ? Number(((basePoints * params.cleanBonusPct) / 100).toFixed(2))
      : 0;
  const totalPoints = Number((basePoints + bonusPoints).toFixed(2));
  return { basePoints, bonusPoints, totalPoints };
}

export const rewardsService = {
  async creditCollectionReward(
    tx: Prisma.TransactionClient,
    params: {
      contributorId: string;
      wasteBatchId: string;
      batchNumber: string;
      plasticTypeId: string;
      verifiedWeightKg: number;
      isCleanSegregated: boolean;
      idempotencyKey: string;
    }
  ) {
    // Idempotency check: prevent duplicate credits for the same collection
    const existingTx = await tx.rewardTransaction.findUnique({
      where: { idempotencyKey: params.idempotencyKey },
    });
    if (existingTx) {
      return { alreadyCredited: true, transaction: existingTx, pointsCredited: Number(existingTx.points) };
    }

    const rule = await tx.rewardRule.findUnique({
      where: { plasticTypeId: params.plasticTypeId },
      include: { plasticType: true },
    });

    const pointsPerKg = rule ? Number(rule.pointsPerKg) : 10;
    const cleanBonusPct = rule ? Number(rule.cleanSegregationBonusPct) : 0;

    const { basePoints, bonusPoints, totalPoints } = calculateRewardPoints({
      recycledWeightKg: params.verifiedWeightKg,
      pointsPerKg,
      isCleanSegregated: params.isCleanSegregated,
      cleanBonusPct,
    });

    if (totalPoints <= 0) {
      return { alreadyCredited: false, transaction: null, pointsCredited: 0 };
    }

    const wallet = await tx.rewardWallet.upsert({
      where: { userId: params.contributorId },
      update: {
        balancePoints: { increment: new Prisma.Decimal(totalPoints) },
        lifetimeEarned: { increment: new Prisma.Decimal(totalPoints) },
      },
      create: {
        userId: params.contributorId,
        balancePoints: new Prisma.Decimal(totalPoints),
        lifetimeEarned: new Prisma.Decimal(totalPoints),
      },
    });

    const transaction = await tx.rewardTransaction.create({
      data: {
        walletId: wallet.id,
        wasteBatchId: params.wasteBatchId,
        type: 'EARNED_RECYCLING',
        points: new Prisma.Decimal(totalPoints),
        idempotencyKey: params.idempotencyKey,
        description: `Verified collection of ${params.verifiedWeightKg} kg (${rule?.plasticType.code || 'PLASTIC'}) for batch ${params.batchNumber}`,
        metadata: {
          basePoints,
          bonusPoints,
          pointsPerKg,
          verifiedWeightKg: params.verifiedWeightKg,
        },
      },
    });

    await tx.wasteBatch.update({
      where: { id: params.wasteBatchId },
      data: { rewardCredited: true },
    });

    const notif = await tx.notification.create({
      data: {
        userId: params.contributorId,
        type: 'REWARD_CREDITED',
        title: 'Collection Reward Points Credited',
        message: `You earned ${totalPoints} points for verified collection of ${params.verifiedWeightKg} kg (${params.batchNumber})!`,
        link: '/contributor/rewards',
      },
    });

    emitUserNotification(params.contributorId, notif as unknown as Record<string, unknown>);

    return { alreadyCredited: false, transaction, pointsCredited: totalPoints };
  },

  async getWallet(userId: string) {
    const wallet = await prisma.rewardWallet.findUnique({
      where: { userId },
      include: {
        transactions: { orderBy: { createdAt: 'desc' }, take: 50 },
        redemptions: { orderBy: { createdAt: 'desc' }, take: 20 },
      },
    });
    if (!wallet) {
      return prisma.rewardWallet.create({
        data: { userId },
        include: { transactions: true, redemptions: true },
      });
    }
    return wallet;
  },

  async redeemPoints(userId: string, pointsSpent: number, rewardTitle: string) {
    if (pointsSpent <= 0) {
      throw new BadRequestError('Points to redeem must be positive');
    }

    return prisma.$transaction(async (tx) => {
      const wallet = await tx.rewardWallet.findUnique({ where: { userId } });
      if (!wallet) throw new NotFoundError('Reward wallet not found');

      if (Number(wallet.balancePoints) < pointsSpent) {
        throw new ConflictError('Insufficient reward points balance');
      }

      await tx.rewardWallet.update({
        where: { id: wallet.id },
        data: {
          balancePoints: { decrement: new Prisma.Decimal(pointsSpent) },
          lifetimeRedeemed: { increment: new Prisma.Decimal(pointsSpent) },
        },
      });

      const couponCode = `ECO-${generateSecureToken(4).toUpperCase()}`;

      await tx.rewardTransaction.create({
        data: {
          walletId: wallet.id,
          type: 'REDEEMED',
          points: new Prisma.Decimal(-pointsSpent),
          idempotencyKey: `REDEEM:${wallet.id}:${Date.now()}:${generateSecureToken(4)}`,
          description: `Redeemed ${pointsSpent} points for ${rewardTitle}`,
        },
      });

      return tx.rewardRedemption.create({
        data: {
          walletId: wallet.id,
          pointsSpent: new Prisma.Decimal(pointsSpent),
          rewardTitle,
          couponCode,
          status: 'COMPLETED',
          processedAt: new Date(),
        },
      });
    });
  },
};
