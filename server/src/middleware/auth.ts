import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

export interface AuthPayload {
  userId: string;
  role: Role;
  email: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthPayload;
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7)
        : (req.cookies?.accessToken as string | undefined);

    if (!token) {
      throw new UnauthorizedError('Missing authentication token');
    }

    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AuthPayload;

    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, role: true, email: true, status: true, deletedAt: true },
    });

    if (!user || user.deletedAt) {
      throw new UnauthorizedError('Account no longer exists');
    }

    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      throw new ForbiddenError('Account is suspended or deactivated');
    }

    req.user = {
      userId: user.id,
      role: user.role,
      email: user.email,
    };

    next();
  } catch (err) {
    if (err instanceof UnauthorizedError || err instanceof ForbiddenError) {
      return next(err);
    }
    return next(new UnauthorizedError('Invalid or expired token'));
  }
}

export async function optionalAuthenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7)
        : (req.cookies?.accessToken as string | undefined);

    if (!token) {
      return next();
    }

    const decoded = jwt.verify(token, env.JWT_ACCESS_SECRET) as AuthPayload;
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, role: true, email: true, status: true, deletedAt: true },
    });

    if (user && !user.deletedAt && user.status !== 'SUSPENDED' && user.status !== 'DEACTIVATED') {
      req.user = {
        userId: user.id,
        role: user.role,
        email: user.email,
      };
    }
  } catch {
    // Public fallback: continue unauthenticated if token is invalid/expired
  }
  return next();
}

export function requireRole(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(new UnauthorizedError());
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new ForbiddenError(`Requires one of roles: ${allowedRoles.join(', ')}`));
    }
    next();
  };
}

export async function requireApprovedOperational(req: Request, _res: Response, next: NextFunction) {
  try {
    if (!req.user) {
      return next(new UnauthorizedError());
    }

    if (req.user.role === 'COLLECTOR') {
      const collector = await prisma.collector.findUnique({
        where: { userId: req.user.userId },
        select: { isApproved: true },
      });
      if (!collector || !collector.isApproved) {
        return next(new ForbiddenError('Collector account is pending administrator approval'));
      }
    } else if (req.user.role === 'RECYCLING_CENTER') {
      const center = await prisma.recyclingCenter.findUnique({
        where: { userId: req.user.userId },
        select: { isApproved: true },
      });
      if (!center || !center.isApproved) {
        return next(new ForbiddenError('Recycling center account is pending administrator approval'));
      }
    }

    next();
  } catch (err) {
    next(err);
  }
}
