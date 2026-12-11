import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { MulterError } from 'multer';
import { AppError } from '../utils/errors';
import { env } from '../config/env';

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      success: false,
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
  }

  if (err instanceof ZodError) {
    return res.status(400).json({
      success: false,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: err.errors.map((e) => ({
        path: e.path.join('.'),
        message: e.message,
      })),
    });
  }

  if (err instanceof MulterError) {
    return res.status(400).json({
      success: false,
      code: 'UPLOAD_ERROR',
      message: err.message,
    });
  }

  // Prisma known request & initialization errors
  const prismaErr = err as { code?: string; name?: string; meta?: { target?: string[] } };
  if (
    prismaErr.name === 'PrismaClientInitializationError' ||
    prismaErr.code === 'P1000' ||
    prismaErr.code === 'P1001' ||
    prismaErr.code === 'P1002' ||
    prismaErr.code === 'P1012' ||
    prismaErr.code === 'P2024'
  ) {
    return res.status(503).json({
      success: false,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database service is currently unavailable. Please verify PostgreSQL is running and DATABASE_URL is configured.',
    });
  }
  if (prismaErr.code === 'P2002') {
    return res.status(409).json({
      success: false,
      code: 'UNIQUE_CONSTRAINT',
      message: `Duplicate value for ${prismaErr.meta?.target?.join(', ') || 'unique field'}`,
    });
  }
  if (prismaErr.code === 'P2025') {
    return res.status(404).json({
      success: false,
      code: 'NOT_FOUND',
      message: 'Record not found',
    });
  }

  if (env.NODE_ENV !== 'test') {
    console.error('Unhandled error:', err.message);
  }

  return res.status(500).json({
    success: false,
    code: 'INTERNAL_SERVER_ERROR',
    message: env.NODE_ENV === 'production' ? 'An unexpected error occurred' : err.message,
  });
}
