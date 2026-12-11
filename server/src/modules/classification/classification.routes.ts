import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { authenticate, optionalAuthenticate, requireRole } from '../../middleware/auth';
import { uploadImages } from '../../middleware/upload';
import { validate } from '../../middleware/validate';
import { aiClassifyLimiter, chatbotLimiter } from '../../middleware/rateLimiter';
import { aiService } from './ai.service';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';
import { BadRequestError } from '../../utils/errors';

const router = Router();

router.get('/status', (_req: Request, res: Response) => {
  return sendSuccess(res, aiService.getStatus(), 'AI classification service status');
});

router.get('/plastic-types', async (_req: Request, res: Response) => {
  const types = await prisma.plasticType.findMany({
    where: { isActive: true },
    orderBy: { resinCode: 'asc' },
  });
  return sendSuccess(res, types);
});

router.post(
  '/analyze',
  authenticate,
  aiClassifyLimiter,
  uploadImages.single('image'),
  async (req: Request, res: Response) => {
    if (!req.file) {
      throw new BadRequestError('Please upload an image for AI analysis');
    }
    const analysis = await aiService.classifyImage(req.file.buffer, req.file.mimetype);
    return sendSuccess(res, analysis, 'AI analysis completed');
  }
);

router.post(
  '/assistant',
  optionalAuthenticate,
  chatbotLimiter,
  validate({
    body: z.object({
      message: z.string().min(1).max(1000),
      language: z.enum(['en', 'te', 'hi']).default('en'),
    }),
  }),
  async (req: Request, res: Response) => {
    const result = await aiService.chatAssistant({
      message: req.body.message,
      language: req.body.language,
      userId: req.user?.userId,
    });
    return sendSuccess(res, result);
  }
);

router.get(
  '/history',
  authenticate,
  requireRole('ADMIN'),
  async (_req: Request, res: Response) => {
    const predictions = await prisma.aIPrediction.findMany({
      take: 50,
      orderBy: { createdAt: 'desc' },
      include: {
        wasteBatch: { select: { batchNumber: true, status: true } },
        correctedBy: { select: { fullName: true } },
      },
    });
    return sendSuccess(res, predictions);
  }
);

export default router;
