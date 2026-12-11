import { Router, Request, Response } from 'express';
import { z } from 'zod';
import bcrypt from 'bcryptjs';
import { AccountStatus, Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { parsePagination, sendSuccess } from '../../utils/response';
import { BadRequestError, NotFoundError } from '../../utils/errors';
import { recordAuditLog } from '../../services/audit.service';
import { geocodeAddressNominatim } from '../facilities/discovery.service';

const router = Router();

const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(120).optional(),
  phone: z.string().min(7).max(20).optional(),
  address: z.string().max(300).optional(),
  landmark: z.string().max(200).optional(),
  city: z.string().max(100).optional(),
  district: z.string().max(100).optional(),
  state: z.string().max(100).optional(),
  postalCode: z.string().max(20).optional(),
  country: z.string().max(80).optional(),
  latitude: z.coerce.number().optional(),
  longitude: z.coerce.number().optional(),
  geocodeAccuracy: z.string().max(60).optional(),
  preferredLang: z.enum(['en', 'te', 'hi']).optional(),
  cameraConsent: z.boolean().optional(),
  locationConsent: z.boolean().optional(),
  emailNotify: z.boolean().optional(),
  department: z.string().max(100).optional(),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).regex(/[A-Z]/).regex(/[0-9]/),
});

router.patch(
  '/profile',
  authenticate,
  validate({ body: updateProfileSchema }),
  async (req: Request, res: Response) => {
    const userId = req.user!.userId;
    const { fullName, phone, department, ...profileFields } = req.body;

    // Auto-geocode when address fields change and explicit coordinates weren't supplied
    const hasAddressInput = Boolean(
      profileFields.address ||
        profileFields.city ||
        profileFields.district ||
        profileFields.state ||
        profileFields.postalCode
    );
    if (
      hasAddressInput &&
      (profileFields.latitude === undefined || profileFields.longitude === undefined)
    ) {
      const queryStr = [
        profileFields.address,
        profileFields.landmark,
        profileFields.city,
        profileFields.district,
        profileFields.state,
        profileFields.postalCode,
        profileFields.country || 'India',
      ]
        .filter(Boolean)
        .join(', ');
      const geo = await geocodeAddressNominatim(queryStr).catch(() => null);
      if (geo) {
        profileFields.latitude = geo.latitude;
        profileFields.longitude = geo.longitude;
        profileFields.geocodeAccuracy = profileFields.geocodeAccuracy || 'NOMINATIM_GEOCODE';
      }
    }

    if (hasAddressInput || profileFields.latitude !== undefined || profileFields.longitude !== undefined) {
      profileFields.lastLocationUpdate = new Date();
    }

    const updated = await prisma.$transaction(async (tx) => {
      if (fullName || phone || department !== undefined) {
        await tx.user.update({
          where: { id: userId },
          data: {
            ...(fullName ? { fullName } : {}),
            ...(phone ? { phone } : {}),
            ...(department !== undefined ? { department } : {}),
          },
        });
      }

      return tx.userProfile.upsert({
        where: { userId },
        update: profileFields,
        create: { userId, ...profileFields },
      });
    }, { maxWait: 10000, timeout: 20000 });

    return sendSuccess(res, updated, 'Profile updated successfully');
  }
);

router.post(
  '/change-password',
  authenticate,
  validate({ body: changePasswordSchema }),
  async (req: Request, res: Response) => {
    const user = await prisma.user.findUnique({ where: { id: req.user!.userId } });
    if (!user) throw new NotFoundError('User not found');

    const match = await bcrypt.compare(req.body.currentPassword, user.passwordHash);
    if (!match) throw new BadRequestError('Current password is incorrect');

    const passwordHash = await bcrypt.hash(req.body.newPassword, 12);
    await prisma.user.update({ where: { id: user.id }, data: { passwordHash } });

    await recordAuditLog({
      userId: user.id,
      action: 'PASSWORD_CHANGED',
      entityType: 'User',
      entityId: user.id,
      ipAddress: req.ip,
    });

    return sendSuccess(res, { changed: true }, 'Password changed successfully');
  }
);

// Admin: List users with search, role, status, pagination
router.get(
  '/',
  authenticate,
  requireRole('ADMIN'),
  async (req: Request, res: Response) => {
    const { page, limit, skip } = parsePagination(req.query as Record<string, unknown>);
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const role = typeof req.query.role === 'string' ? (req.query.role as Role) : undefined;
    const status = typeof req.query.status === 'string' ? (req.query.status as AccountStatus) : undefined;

    const where = {
      deletedAt: null,
      ...(role ? { role } : {}),
      ...(status ? { status } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' as const } },
              { email: { contains: search, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          role: true,
          status: true,
          emailVerified: true,
          createdAt: true,
          lastLoginAt: true,
          collector: { select: { id: true, isApproved: true, serviceArea: true, vehicleType: true } },
          recyclingCenter: { select: { id: true, isApproved: true, centerName: true, city: true } },
        },
      }),
      prisma.user.count({ where }),
    ]);

    return sendSuccess(res, users, 'Users retrieved', 200, {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    });
  }
);

// Admin: Pending approvals for Collectors & Recycling Centers
router.get(
  '/pending-approvals',
  authenticate,
  requireRole('ADMIN'),
  async (_req: Request, res: Response) => {
    const [collectors, centers] = await Promise.all([
      prisma.collector.findMany({
        where: { isApproved: false, deletedAt: null },
        include: { user: { select: { id: true, fullName: true, email: true, phone: true, createdAt: true } } },
        orderBy: { createdAt: 'asc' },
      }),
      prisma.recyclingCenter.findMany({
        where: { isApproved: false, deletedAt: null },
        include: { user: { select: { id: true, fullName: true, email: true, phone: true, createdAt: true } } },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    return sendSuccess(res, { collectors, centers });
  }
);

// Admin: Approve or reject collector/center
router.patch(
  '/:id/approval',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      approved: z.boolean(),
      remarks: z.string().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const targetUser = await prisma.user.findUnique({
      where: { id: String(req.params.id) },
      include: { collector: true, recyclingCenter: true },
    });
    if (!targetUser) throw new NotFoundError('User not found');

    const { approved } = req.body;
    const newStatus: AccountStatus = approved ? 'ACTIVE' : 'SUSPENDED';

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUser.id },
        data: { status: newStatus },
      });

      if (targetUser.collector) {
        await tx.collector.update({
          where: { id: targetUser.collector.id },
          data: {
            isApproved: approved,
            approvedAt: approved ? new Date() : null,
            approvedById: req.user!.userId,
          },
        });
      }

      if (targetUser.recyclingCenter) {
        await tx.recyclingCenter.update({
          where: { id: targetUser.recyclingCenter.id },
          data: {
            isApproved: approved,
            approvedAt: approved ? new Date() : null,
            approvedById: req.user!.userId,
          },
        });
      }

      await tx.notification.create({
        data: {
          userId: targetUser.id,
          type: 'ACCOUNT_APPROVAL',
          title: approved ? 'Account Approved' : 'Account Approval Declined',
          message: approved
            ? 'Your EcoTrace AI operational account has been approved by an administrator.'
            : `Your operational account approval was declined. ${req.body.remarks || ''}`.trim(),
        },
      });
    });

    await recordAuditLog({
      userId: req.user!.userId,
      action: approved ? 'ACCOUNT_APPROVED' : 'ACCOUNT_REJECTED',
      entityType: 'User',
      entityId: targetUser.id,
      ipAddress: req.ip,
      details: { remarks: req.body.remarks },
    });

    return sendSuccess(res, { userId: targetUser.id, approved, status: newStatus });
  }
);

// Admin: Update user status (Activate / Suspend / Soft Delete)
router.patch(
  '/:id/status',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      status: z.enum(['ACTIVE', 'SUSPENDED', 'DEACTIVATED']),
    }),
  }),
  async (req: Request, res: Response) => {
    const updated = await prisma.user.update({
      where: { id: String(req.params.id) },
      data: {
        status: req.body.status,
        ...(req.body.status === 'DEACTIVATED' ? { deletedAt: new Date() } : { deletedAt: null }),
      },
      select: { id: true, email: true, fullName: true, status: true },
    });

    await recordAuditLog({
      userId: req.user!.userId,
      action: 'USER_STATUS_UPDATED',
      entityType: 'User',
      entityId: updated.id,
      ipAddress: req.ip,
      details: { status: req.body.status },
    });

    return sendSuccess(res, updated, 'User status updated');
  }
);

export default router;
