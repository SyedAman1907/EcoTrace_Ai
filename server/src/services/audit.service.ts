import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

export interface AuditEntry {
  userId?: string;
  action: string;
  entityType: string;
  entityId?: string;
  ipAddress?: string;
  userAgent?: string;
  details?: Record<string, unknown>;
}

export async function recordAuditLog(entry: AuditEntry): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: entry.userId,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
        details: entry.details as Prisma.InputJsonValue | undefined,
      },
    });
  } catch (err) {
    console.error('Audit log error:', (err as Error).message);
  }
}
