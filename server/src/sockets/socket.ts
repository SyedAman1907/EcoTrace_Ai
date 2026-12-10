import { Server as HttpServer } from 'http';
import { Server, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { AuthPayload } from '../middleware/auth';

let io: Server | null = null;

export function initSocketServer(httpServer: HttpServer): Server {
  const allowedOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim());

  io = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      credentials: true,
    },
  });

  io.use((socket: Socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) {
        return next(new Error('Authentication token required for Socket.IO'));
      }
      const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AuthPayload;
      socket.data.user = decoded;
      next();
    } catch {
      next(new Error('Invalid Socket.IO token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user as AuthPayload;
    socket.join(`user:${user.userId}`);
    socket.join(`role:${user.role}`);

    socket.on('subscribe:batch', (batchId: string) => {
      if (typeof batchId === 'string' && batchId.length <= 64) {
        socket.join(`batch:${batchId}`);
      }
    });

    socket.on('unsubscribe:batch', (batchId: string) => {
      if (typeof batchId === 'string') {
        socket.leave(`batch:${batchId}`);
      }
    });
  });

  return io;
}

export function getIO(): Server | null {
  return io;
}

export function emitBatchUpdate(batchId: string, contributorId: string, payload: Record<string, unknown>) {
  if (!io) return;
  io.to(`batch:${batchId}`).emit('batch:updated', payload);
  io.to(`user:${contributorId}`).emit('batch:updated', payload);
  io.to('role:ADMIN').emit('batch:updated', payload);
}

export function emitUserNotification(userId: string, notification: Record<string, unknown>) {
  if (!io) return;
  io.to(`user:${userId}`).emit('notification:new', notification);
}
