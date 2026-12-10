import { Router, Request, Response } from 'express';
import { authenticate } from '../../middleware/auth';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';

const router = Router();

router.get('/', authenticate, async (req: Request, res: Response) => {
  const notifications = await prisma.notification.findMany({
    where: { userId: req.user!.userId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  const unreadCount = await prisma.notification.count({
    where: { userId: req.user!.userId, isRead: false },
  });
  return sendSuccess(res, { notifications, unreadCount });
});

router.patch('/:id/read', authenticate, async (req: Request, res: Response) => {
  await prisma.notification.updateMany({
    where: { id: String(req.params.id), userId: req.user!.userId },
    data: { isRead: true },
  });
  return sendSuccess(res, { read: true });
});

router.patch('/read-all', authenticate, async (req: Request, res: Response) => {
  await prisma.notification.updateMany({
    where: { userId: req.user!.userId, isRead: false },
    data: { isRead: true },
  });
  return sendSuccess(res, { readAll: true });
});

export default router;
