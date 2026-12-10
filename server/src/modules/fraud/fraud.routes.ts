import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { FraudAlertStatus, FraudSeverity } from '@prisma/client';
import { authenticate, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../../services/audit.service';

const router = Router();

export function evaluateDeterministicFraudRisk(input: {
  duplicateImageCount: number;
  estimatedWeightKg: number;
  maxClaimWeightKg: number;
  recentRejectedCount: number;
  weightDiscrepancyPct?: number;
}) {
  const anomalies: string[] = [];
  let riskScore = 0;

  if (input.duplicateImageCount > 0) {
    anomalies.push('DUPLICATE_IMAGE_DETECTED');
    riskScore += 45;
  }
  if (input.estimatedWeightKg > input.maxClaimWeightKg) {
    anomalies.push('EXCESSIVE_WEIGHT_CLAIM');
    riskScore += 35;
  }
  if (input.recentRejectedCount >= 3) {
    anomalies.push('REPEATED_REJECTED_SUBMISSIONS');
    riskScore += 25;
  }
  if (input.weightDiscrepancyPct && input.weightDiscrepancyPct > 10) {
    anomalies.push('COLLECTION_RECEIPT_DISCREPANCY');
    riskScore += 30;
  }

  riskScore = Math.min(100, riskScore);
  const severity: FraudSeverity =
    riskScore >= 80 ? 'CRITICAL' : riskScore >= 60 ? 'HIGH' : riskScore >= 30 ? 'MEDIUM' : 'LOW';

  return {
    riskScore,
    severity,
    anomalies,
    requiresManualReview: riskScore >= 50,
  };
}

router.get(
  '/',
  authenticate,
  requireRole('ADMIN'),
  async (req: Request, res: Response) => {
    const status =
      typeof req.query.status === 'string' ? (req.query.status as FraudAlertStatus) : undefined;

    const alerts = await prisma.fraudAlert.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        wasteBatch: { select: { id: true, batchNumber: true, status: true, estimatedWeightKg: true } },
        reviewedBy: { select: { fullName: true } },
      },
    });
    return sendSuccess(res, alerts);
  }
);

router.patch(
  '/:id/review',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      status: z.enum(['UNDER_REVIEW', 'RESOLVED_VALID', 'RESOLVED_FRAUD', 'DISMISSED']),
      reviewNotes: z.string().min(3),
    }),
  }),
  async (req: Request, res: Response) => {
    const alert = await prisma.fraudAlert.update({
      where: { id: String(req.params.id) },
      data: {
        status: req.body.status,
        reviewNotes: req.body.reviewNotes,
        reviewedById: req.user!.userId,
        reviewedAt: new Date(),
      },
    });

    if (alert.wasteBatchId && req.body.status === 'RESOLVED_VALID') {
      await prisma.wasteBatch.update({
        where: { id: alert.wasteBatchId },
        data: { requiresManualReview: false },
      });
    }

    await recordAuditLog({
      userId: req.user!.userId,
      action: 'FRAUD_ALERT_REVIEWED',
      entityType: 'FraudAlert',
      entityId: alert.id,
      ipAddress: req.ip,
      details: { status: req.body.status, notes: req.body.reviewNotes },
    });

    return sendSuccess(res, alert, 'Fraud alert updated');
  }
);

export default router;
