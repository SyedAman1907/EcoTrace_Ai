import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Prisma, RegenerationStage } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireApprovedOperational, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { sendSuccess } from '../../utils/response';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../utils/errors';
import QRCode from 'qrcode';
import { generateSecureToken } from '../../utils/crypto';
import { env } from '../../config/env';

const router = Router();

// Record a plastic regeneration stage for a waste batch
router.post(
  '/process/:batchId',
  authenticate,
  requireRole('RECYCLING_CENTER', 'ADMIN'),
  requireApprovedOperational,
  validate({
    body: z.object({
      stage: z.nativeEnum(RegenerationStage),
      notes: z.string().optional(),
      evidenceUrls: z.array(z.string()).optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const batch = await prisma.wasteBatch.findUnique({ where: { id: String(req.params.batchId) } });
    if (!batch) throw new NotFoundError('Waste batch not found');

    let centerId = batch.recyclingCenterId;
    if (req.user!.role === 'RECYCLING_CENTER') {
      const center = await prisma.recyclingCenter.findUnique({
        where: { userId: req.user!.userId },
      });
      if (!center) throw new ForbiddenError('Recycling center profile required');
      centerId = center.id;
    }
    if (!centerId) {
      throw new BadRequestError('Batch is not assigned to a recycling center');
    }

    const proc = await prisma.recyclingProcess.create({
      data: {
        wasteBatchId: batch.id,
        recyclingCenterId: centerId,
        stage: req.body.stage,
        notes: req.body.notes,
        evidenceUrls: req.body.evidenceUrls || [],
        recordedById: req.user!.userId,
      },
    });

    return sendSuccess(res, proc, 'Regeneration stage recorded', 201);
  }
);

router.get('/processes/:batchId', authenticate, async (req: Request, res: Response) => {
  const processes = await prisma.recyclingProcess.findMany({
    where: { wasteBatchId: String(req.params.batchId) },
    orderBy: { recordedAt: 'asc' },
  });
  return sendSuccess(res, processes);
});

// Create Recycled Material Output Batch (Flakes / Granules / Pellets) from 1+ WasteBatches
router.post(
  '/output-batch',
  authenticate,
  requireRole('RECYCLING_CENTER', 'ADMIN'),
  requireApprovedOperational,
  validate({
    body: z.object({
      inputPlasticCategory: z.string().min(2),
      outputMaterialType: z.enum([
        'PET_FLAKES',
        'HDPE_GRANULES',
        'PP_PELLETS',
        'LDPE_GRANULES',
        'OTHER_RESIN',
        'RECOVERED_PLASTIC',
        'RECOVERED_COPPER',
        'RECOVERED_ALUMINIUM',
        'RECOVERED_STEEL',
        'RECOVERED_OTHER_EWASTE',
      ]),
      outputWeightKg: z.coerce.number().positive(),
      rejectedWeightKg: z.coerce.number().min(0).default(0),
      processingLossKg: z.coerce.number().min(0).default(0),
      qualityGrade: z.string().optional(),
      evidenceUrls: z.array(z.string()).optional(),
      inputs: z
        .array(
          z.object({
            wasteBatchId: z.string().uuid(),
            contributedWeightKg: z.coerce.number().positive(),
          })
        )
        .min(1),
    }),
  }),
  async (req: Request, res: Response) => {
    const center = await prisma.recyclingCenter.findUnique({
      where: { userId: req.user!.userId },
    });
    const centerId = center?.id || req.body.recyclingCenterId;
    if (!centerId && req.user!.role === 'RECYCLING_CENTER') {
      throw new ForbiddenError('Recycling center profile required');
    }

    const totalInputWeightKg = req.body.inputs.reduce(
      (acc: number, i: { contributedWeightKg: number }) => acc + i.contributedWeightKg,
      0
    );

    const accounted =
      req.body.outputWeightKg + req.body.rejectedWeightKg + req.body.processingLossKg;
    if (accounted > totalInputWeightKg + 0.001) {
      throw new BadRequestError(
        `Mass balance violation: output + rejected + loss (${accounted} kg) exceeds total input (${totalInputWeightKg} kg)`
      );
    }

    const count = await prisma.recycledMaterialBatch.count();
    const outputBatchNumber = `REGEN-${new Date().getFullYear()}-${String(count + 1).padStart(
      6,
      '0'
    )}`;
    const qrToken = `ECOREGEN-${generateSecureToken(16)}`;
    const verifyUrl = `${env.CLIENT_URL.replace(/\/+$/, '')}/track/${encodeURIComponent(outputBatchNumber)}?t=${encodeURIComponent(qrToken)}`;
    const qrDataUrl = await QRCode.toDataURL(verifyUrl, {
      errorCorrectionLevel: 'M',
      margin: 4,
      width: 280,
      color: { dark: '#142D23', light: '#FFFFFF' },
    });

    const created = await prisma.recycledMaterialBatch.create({
      data: {
        outputBatchNumber,
        recyclingCenterId: centerId || 'ADMIN_VERIFIED',
        inputPlasticCategory: req.body.inputPlasticCategory,
        outputMaterialType: req.body.outputMaterialType,
        totalInputWeightKg: new Prisma.Decimal(totalInputWeightKg),
        outputWeightKg: new Prisma.Decimal(req.body.outputWeightKg),
        rejectedWeightKg: new Prisma.Decimal(req.body.rejectedWeightKg),
        processingLossKg: new Prisma.Decimal(req.body.processingLossKg),
        qualityGrade: req.body.qualityGrade,
        qrToken,
        qrDataUrl,
        evidenceUrls: req.body.evidenceUrls || [],
        massBalanceVerified: true,
        inputs: {
          create: req.body.inputs.map((inp: { wasteBatchId: string; contributedWeightKg: number }) => ({
            wasteBatchId: inp.wasteBatchId,
            contributedWeightKg: new Prisma.Decimal(inp.contributedWeightKg),
          })),
        },
      },
      include: { inputs: true },
    });

    return sendSuccess(res, created, 'Recycled material passport created', 201);
  }
);

router.get('/output-batches', authenticate, async (req: Request, res: Response) => {
  let centerFilter: Record<string, string> = {};
  if (req.user!.role === 'RECYCLING_CENTER') {
    const center = await prisma.recyclingCenter.findUnique({
      where: { userId: req.user!.userId },
    });
    if (center) centerFilter = { recyclingCenterId: center.id };
  }

  const list = await prisma.recycledMaterialBatch.findMany({
    where: centerFilter,
    include: { inputs: true, dispatches: true },
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
  return sendSuccess(res, list);
});

router.post(
  '/output-batch/:id/dispatch',
  authenticate,
  requireRole('RECYCLING_CENTER', 'ADMIN'),
  validate({
    body: z.object({
      manufacturerName: z.string().min(2),
      destinationCity: z.string().min(2),
      dispatchedWeightKg: z.coerce.number().positive(),
    }),
  }),
  async (req: Request, res: Response) => {
    const batch = await prisma.recycledMaterialBatch.findUnique({
      where: { id: String(req.params.id) },
      include: { dispatches: true },
    });
    if (!batch) throw new NotFoundError('Recycled material batch not found');

    const alreadyDispatched = batch.dispatches.reduce(
      (acc, d) => acc + Number(d.dispatchedWeightKg),
      0
    );
    if (alreadyDispatched + req.body.dispatchedWeightKg > Number(batch.outputWeightKg)) {
      throw new BadRequestError('Dispatched weight exceeds remaining output material inventory');
    }

    const dispatch = await prisma.materialDispatch.create({
      data: {
        recycledMaterialBatchId: batch.id,
        manufacturerName: req.body.manufacturerName,
        destinationCity: req.body.destinationCity,
        dispatchedWeightKg: new Prisma.Decimal(req.body.dispatchedWeightKg),
      },
    });
    return sendSuccess(res, dispatch, 'Material dispatch recorded', 201);
  }
);

export default router;
