import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { authenticate, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/response';
import { NotFoundError } from '../../utils/errors';
import { recordAuditLog } from '../../services/audit.service';
import { storageService } from '../../services/storage.service';
import { aiService } from '../classification/ai.service';
import { emailService } from '../../services/email.service';
import { getIO } from '../../sockets/socket';
import { uploadImages } from '../../middleware/upload';
import { geocodeAddressNominatim } from '../facilities/discovery.service';
import { GoogleGenerativeAI } from '@google/generative-ai';

const router = Router();

router.use(authenticate, requireRole('ADMIN'));

// GET /api/admin/pending-users — returns pending, approved, rejected, and suspended operational accounts
router.get('/pending-users', async (_req: Request, res: Response) => {
  const operationalUsers = await prisma.user.findMany({
    where: {
      role: { in: ['COLLECTOR', 'RECYCLING_CENTER'] },
      deletedAt: null,
    },
    orderBy: { createdAt: 'desc' },
    select: {
      id: true,
      email: true,
      fullName: true,
      phone: true,
      role: true,
      status: true,
      emailVerified: true,
      rejectionReason: true,
      createdAt: true,
      collector: {
        select: {
          id: true,
          vehicleType: true,
          vehicleNumber: true,
          maxCapacityKg: true,
          serviceArea: true,
          isApproved: true,
          approvedAt: true,
        },
      },
      recyclingCenter: {
        select: {
          id: true,
          centerName: true,
          registrationNumber: true,
          address: true,
          city: true,
          state: true,
          isApproved: true,
          approvedAt: true,
        },
      },
    },
  });

  return sendSuccess(res, {
    pending: operationalUsers.filter((u) => u.status === 'PENDING_APPROVAL'),
    approved: operationalUsers.filter((u) => u.status === 'ACTIVE'),
    rejected: operationalUsers.filter((u) => u.status === 'REJECTED'),
    suspended: operationalUsers.filter((u) => u.status === 'SUSPENDED'),
  });
});

// PATCH /api/admin/users/:id/approve
router.patch('/users/:id/approve', async (req: Request, res: Response) => {
  const target = await prisma.user.findUnique({
    where: { id: String(req.params.id) },
    include: { collector: true, recyclingCenter: true },
  });
  if (!target) throw new NotFoundError('User not found.');

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: target.id },
      data: { status: 'ACTIVE', rejectionReason: null },
    });
    if (target.collector) {
      await tx.collector.update({
        where: { id: target.collector.id },
        data: {
          isApproved: true,
          approvedAt: new Date(),
          approvedById: req.user!.userId,
        },
      });
    }
    if (target.recyclingCenter) {
      await tx.recyclingCenter.update({
        where: { id: target.recyclingCenter.id },
        data: {
          isApproved: true,
          approvedAt: new Date(),
          approvedById: req.user!.userId,
        },
      });
    }
    await tx.notification.create({
      data: {
        userId: target.id,
        type: 'ACCOUNT_APPROVED',
        title: 'Account Approved',
        message: 'Your EcoTrace AI operational account has been approved. You now have full portal access.',
      },
    });
  }, { maxWait: 10000, timeout: 20000 });

  await recordAuditLog({
    userId: req.user!.userId,
    action: 'ADMIN_APPROVED_USER',
    entityType: 'User',
    entityId: target.id,
    ipAddress: req.ip,
  });

  const roleLabel = target.role === 'RECYCLING_CENTER' ? 'Recycling Center' : 'Collector';
  emailService.sendAccountApproval(target.email, target.fullName, roleLabel, true);

  return sendSuccess(res, { id: target.id, status: 'ACTIVE' }, 'Account approved');
});

// PATCH /api/admin/users/:id/reject
router.patch(
  '/users/:id/reject',
  validate({
    body: z.object({
      rejectionReason: z.string().min(3, 'Please provide a rejection reason.'),
    }),
  }),
  async (req: Request, res: Response) => {
    const target = await prisma.user.findUnique({
      where: { id: String(req.params.id) },
      include: { collector: true, recyclingCenter: true },
    });
    if (!target) throw new NotFoundError('User not found.');

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: target.id },
        data: { status: 'REJECTED', rejectionReason: req.body.rejectionReason },
      });
      if (target.collector) {
        await tx.collector.update({
          where: { id: target.collector.id },
          data: { isApproved: false },
        });
      }
      if (target.recyclingCenter) {
        await tx.recyclingCenter.update({
          where: { id: target.recyclingCenter.id },
          data: { isApproved: false },
        });
      }
      await tx.notification.create({
        data: {
          userId: target.id,
          type: 'ACCOUNT_REJECTED',
          title: 'Registration Declined',
          message: `Your registration was declined. Reason: ${req.body.rejectionReason}`,
        },
      });
    }, { maxWait: 10000, timeout: 20000 });

    await recordAuditLog({
      userId: req.user!.userId,
      action: 'ADMIN_REJECTED_USER',
      entityType: 'User',
      entityId: target.id,
      ipAddress: req.ip,
      details: { rejectionReason: req.body.rejectionReason },
    });

    const roleLabel = target.role === 'RECYCLING_CENTER' ? 'Recycling Center' : 'Collector';
    emailService.sendAccountApproval(
      target.email,
      target.fullName,
      roleLabel,
      false,
      req.body.rejectionReason
    );

    return sendSuccess(res, { id: target.id, status: 'REJECTED' }, 'Account rejected');
  }
);

// PATCH /api/admin/users/:id/suspend
router.patch('/users/:id/suspend', async (req: Request, res: Response) => {
  const target = await prisma.user.findUnique({ where: { id: String(req.params.id) } });
  if (!target) throw new NotFoundError('User not found.');

  await prisma.$transaction([
    prisma.user.update({
      where: { id: target.id },
      data: { status: 'SUSPENDED' },
    }),
    prisma.refreshToken.updateMany({
      where: { userId: target.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await recordAuditLog({
    userId: req.user!.userId,
    action: 'ADMIN_SUSPENDED_USER',
    entityType: 'User',
    entityId: target.id,
    ipAddress: req.ip,
  });

  return sendSuccess(res, { id: target.id, status: 'SUSPENDED' }, 'Account suspended');
});

// POST /api/admin/rewards/adjust — audited reward adjustment
router.post(
  '/rewards/adjust',
  validate({
    body: z.object({
      userId: z.string().uuid(),
      points: z.coerce.number().refine((n) => n !== 0, 'Adjustment points cannot be zero'),
      reason: z.string().min(5),
      wasteBatchId: z.string().uuid().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const { userId, points, reason, wasteBatchId } = req.body;
    const txResult = await prisma.$transaction(async (tx) => {
      const wallet = await tx.rewardWallet.upsert({
        where: { userId },
        update: { balancePoints: { increment: points } },
        create: { userId, balancePoints: Math.max(0, points) },
      });

      const rewardTx = await tx.rewardTransaction.create({
        data: {
          walletId: wallet.id,
          wasteBatchId,
          type: 'ADMIN_ADJUSTMENT',
          points,
          idempotencyKey: `ADMIN_ADJ:${userId}:${Date.now()}`,
          description: `Admin adjustment: ${reason}`,
        },
      });

      return { wallet, rewardTx };
    });

    await recordAuditLog({
      userId: req.user!.userId,
      action: 'ADMIN_REWARD_ADJUSTMENT',
      entityType: 'RewardWallet',
      entityId: txResult.wallet.id,
      ipAddress: req.ip,
      details: { targetUserId: userId, points, reason, wasteBatchId },
    });

    return sendSuccess(res, txResult, 'Reward adjustment recorded', 201);
  }
);

// GET /api/admin/integration-status
router.get('/integration-status', async (req: Request, res: Response) => {
  const runLiveTest = req.query.test === 'true';

  const dbStart = Date.now();
  let dbConnected = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbConnected = true;
  } catch {
    dbConnected = false;
  }
  const dbLatencyMs = Date.now() - dbStart;

  const cloudStart = Date.now();
  let cloudinaryStatus: 'connected' | 'configured' | 'not_configured' =
    storageService.isCloudinaryConfigured() ? 'configured' : 'not_configured';
  if (runLiveTest && storageService.isCloudinaryConfigured()) {
    cloudinaryStatus = (await storageService.pingCloudinary()) ? 'connected' : 'not_configured';
  }
  const cloudLatencyMs = Date.now() - cloudStart;

  const aiStatusInfo = aiService.getStatus();
  const aiStart = Date.now();
  let geminiStatus: 'connected' | 'configured' | 'not_configured' = aiStatusInfo.geminiConfigured
    ? 'configured'
    : 'not_configured';
  let geminiErrorCategory = aiStatusInfo.usage.lastErrorCategory;
  if (runLiveTest && aiStatusInfo.geminiConfigured && env.GEMINI_API_KEY) {
    try {
      const genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
      const model = genAI.getGenerativeModel({ model: env.GEMINI_MODEL });
      await model.generateContent('Reply OK');
      geminiStatus = 'connected';
      geminiErrorCategory = 'NONE';
    } catch (e) {
      geminiStatus = 'not_configured';
      geminiErrorCategory = (e as Error).message.includes('429') ? 'QUOTA_EXCEEDED' : 'SERVICE_UNAVAILABLE';
    }
  }
  const aiLatencyMs = Date.now() - aiStart;

  const emailStart = Date.now();
  let emailStatus: 'connected' | 'configured' | 'not_configured' = emailService.isConfigured()
    ? 'configured'
    : 'not_configured';
  if (runLiveTest && emailService.isConfigured()) {
    const verify = await emailService.verifyConnection();
    emailStatus = verify.verified ? 'connected' : 'not_configured';
  }
  const emailLatencyMs = Date.now() - emailStart;

  let geocoderStatus: 'connected' | 'idle' = 'idle';
  let geocoderLatencyMs = 0;
  let routerStatus: 'connected' | 'idle' = 'idle';
  let routerLatencyMs = 0;

  if (runLiveTest) {
    const geoStart = Date.now();
    const g = await geocodeAddressNominatim('Nandyal, Andhra Pradesh, India');
    geocoderLatencyMs = Date.now() - geoStart;
    geocoderStatus = g ? 'connected' : 'idle';

    const osrmStart = Date.now();
    try {
      const osrmRes = await fetch(
        'https://router.project-osrm.org/route/v1/driving/78.4836,15.4777;78.0425,15.8309?overview=false',
        { signal: AbortSignal.timeout(5000) }
      );
      routerStatus = osrmRes.ok ? 'connected' : 'idle';
    } catch {
      routerStatus = 'idle';
    }
    routerLatencyMs = Date.now() - osrmStart;
  }

  return sendSuccess(res, {
    backendApi: { status: 'connected', latencyMs: 1 },
    postgresql: { status: dbConnected ? 'connected' : 'disconnected', latencyMs: dbLatencyMs },
    prismaOrm: { status: dbConnected ? 'connected' : 'disconnected', latencyMs: dbLatencyMs },
    cloudinary: { status: cloudinaryStatus, latencyMs: runLiveTest ? cloudLatencyMs : null },
    geminiAi: {
      status: geminiStatus,
      model: env.GEMINI_MODEL,
      errorCategory: geminiErrorCategory,
      latencyMs: runLiveTest ? aiLatencyMs : aiStatusInfo.usage.lastLatencyMs,
      usage: aiStatusInfo.usage,
    },
    authentication: { status: env.JWT_ACCESS_SECRET ? 'configured' : 'not_configured' },
    emailService: { status: emailStatus, latencyMs: runLiveTest ? emailLatencyMs : null },
    geocoding: { status: geocoderStatus, latencyMs: runLiveTest ? geocoderLatencyMs : null },
    routing: { status: routerStatus, latencyMs: runLiveTest ? routerLatencyMs : null },
    socketIo: { status: getIO() ? 'connected' : 'idle' },
    testedLive: runLiveTest,
  });
});

// POST /api/admin/integration-status/test-image
router.post(
  '/integration-status/test-image',
  uploadImages.single('image'),
  async (req: Request, res: Response) => {
    if (!req.file) {
      return sendSuccess(res, { error: 'Please upload a test image' }, 'No file', 400);
    }
    const result = await aiService.classifyImage(req.file.buffer, req.file.mimetype);
    return sendSuccess(res, result, 'Gemini test classification completed');
  }
);

export default router;
