import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { PartnerCategory, Prisma } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/response';
import { recordAuditLog } from '../../services/audit.service';

const router = Router();

// Public/Authenticated Partnership Onboarding Application
router.post(
  '/apply',
  validate({
    body: z.object({
      businessName: z.string().min(2).max(160),
      partnerCategory: z.nativeEnum(PartnerCategory),
      contactPerson: z.string().min(2).max(120),
      email: z.string().trim().toLowerCase().email(),
      phone: z.string().optional(),
      address: z.string().min(3),
      city: z.string().min(2),
      district: z.string().optional(),
      state: z.string().min(2),
      postalCode: z.string().optional(),
      regulatoryDocRef: z.string().optional(),
      supportedPlastics: z.array(z.string()).default(['PET', 'HDPE']),
      serviceArea: z.string().min(2),
      dailyCapacityKg: z.coerce.number().positive().optional(),
      vehicleCount: z.coerce.number().int().min(0).optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const created = await prisma.businessPartnership.create({
      data: {
        ...req.body,
        dailyCapacityKg: req.body.dailyCapacityKg
          ? new Prisma.Decimal(req.body.dailyCapacityKg)
          : undefined,
        status: 'PENDING',
      },
    });
    return sendSuccess(
      res,
      created,
      'Partnership application submitted and awaiting administrator review.',
      201
    );
  }
);

// Admin: List partner applications
router.get(
  '/',
  authenticate,
  requireRole('ADMIN'),
  async (req: Request, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const list = await prisma.businessPartnership.findMany({
      where: status ? { status } : undefined,
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, list);
  }
);

// Admin: Approve or reject partner application
router.patch(
  '/:id/review',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      status: z.enum(['APPROVED', 'REJECTED']),
      rejectionReason: z.string().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const updated = await prisma.businessPartnership.update({
      where: { id: String(req.params.id) },
      data: {
        status: req.body.status,
        rejectionReason: req.body.rejectionReason,
        reviewedById: req.user!.userId,
        reviewedAt: new Date(),
      },
    });

    await recordAuditLog({
      userId: req.user!.userId,
      action: `PARTNERSHIP_${req.body.status}`,
      entityType: 'BusinessPartnership',
      entityId: updated.id,
      details: { status: req.body.status, rejectionReason: req.body.rejectionReason },
    });

    return sendSuccess(res, updated, `Partnership ${req.body.status.toLowerCase()}`);
  }
);

export default router;
