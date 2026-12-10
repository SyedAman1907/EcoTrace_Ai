import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../../utils/errors';
import { generateReferralCode, generateSecureToken, sha256 } from '../../utils/crypto';
import { emailService } from '../../services/email.service';
import { recordAuditLog } from '../../services/audit.service';

export interface RegisterInput {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
  role: 'CONTRIBUTOR' | 'COLLECTOR' | 'RECYCLING_CENTER';
  referralCode?: string;
  organizationCode?: string;
  department?: string;
  vehicleType?: string;
  vehicleNumber?: string;
  maxCapacityKg?: number;
  serviceArea?: string;
  centerName?: string;
  registrationNumber?: string;
  address?: string;
  city?: string;
  state?: string;
  latitude?: number;
  longitude?: number;
  supportedPlastics?: string[];
  storageCapacityKg?: number;
  dailyCapacityKg?: number;
}

function signAccessToken(user: { id: string; role: Role; email: string }): string {
  return jwt.sign(
    { userId: user.id, role: user.role, email: user.email },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.JWT_ACCESS_EXPIRES_IN as jwt.SignOptions['expiresIn'] }
  );
}

async function issueTokens(
  user: { id: string; role: Role; email: string },
  meta?: { userAgent?: string; ipAddress?: string }
) {
  const accessToken = signAccessToken(user);
  const rawRefresh = generateSecureToken(40);
  const tokenHash = sha256(rawRefresh);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      expiresAt,
      userAgent: meta?.userAgent,
      ipAddress: meta?.ipAddress,
    },
  });

  return { accessToken, refreshToken: rawRefresh, expiresAt };
}

export const authService = {
  async register(input: RegisterInput, ipAddress?: string) {
    const existing = await prisma.user.findUnique({ where: { email: input.email } });
    if (existing) {
      throw new ConflictError('Email address is already registered.');
    }

    if (input.role === 'COLLECTOR' && (!input.vehicleType || !input.serviceArea)) {
      throw new BadRequestError('Collectors must provide vehicleType and serviceArea.');
    }

    if (
      input.role === 'RECYCLING_CENTER' &&
      (!input.centerName || !input.registrationNumber || !input.address || !input.city || !input.state)
    ) {
      throw new BadRequestError(
        'Recycling centers must provide centerName, registrationNumber, address, city, and state.'
      );
    }

    let referredById: string | undefined;
    if (input.referralCode) {
      const referrer = await prisma.user.findUnique({
        where: { referralCode: input.referralCode.trim().toUpperCase() },
        select: { id: true },
      });
      if (referrer) {
        referredById = referrer.id;
      }
    }

    let organizationId: string | undefined;
    if (input.organizationCode) {
      const org = await prisma.organization.findUnique({
        where: { code: input.organizationCode.trim().toUpperCase() },
        select: { id: true },
      });
      if (org) {
        organizationId = org.id;
      }
    }

    const passwordHash = await bcrypt.hash(input.password, 12);
    const rawVerifyToken = generateSecureToken(24);
    const verifyTokenHash = sha256(rawVerifyToken);
    const initialStatus = input.role === 'CONTRIBUTOR' ? 'ACTIVE' : 'PENDING_APPROVAL';

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: input.email,
          passwordHash,
          fullName: input.fullName,
          phone: input.phone,
          role: input.role,
          status: initialStatus,
          emailVerified: false,
          referralCode: generateReferralCode(input.fullName),
          referredById,
          organizationId,
          department: input.department,
          profile: {
            create: {
              address: input.address,
              city: input.city,
              state: input.state,
            },
          },
          rewardWallet: {
            create: {},
          },
          emailVerificationTokens: {
            create: {
              tokenHash: verifyTokenHash,
              expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
            },
          },
        },
        select: {
          id: true,
          email: true,
          fullName: true,
          role: true,
          status: true,
          emailVerified: true,
          referralCode: true,
        },
      });

      if (input.role === 'COLLECTOR') {
        await tx.collector.create({
          data: {
            userId: created.id,
            vehicleType: input.vehicleType!,
            vehicleNumber: input.vehicleNumber,
            maxCapacityKg: input.maxCapacityKg || 250,
            serviceArea: input.serviceArea!,
            isApproved: false,
          },
        });
      }

      if (input.role === 'RECYCLING_CENTER') {
        await tx.recyclingCenter.create({
          data: {
            userId: created.id,
            centerName: input.centerName!,
            registrationNumber: input.registrationNumber!,
            address: input.address!,
            city: input.city!,
            state: input.state!,
            latitude: input.latitude ?? null,
            longitude: input.longitude ?? null,
            supportedPlastics: input.supportedPlastics?.length
              ? input.supportedPlastics
              : ['PET', 'HDPE', 'PP'],
            storageCapacityKg: input.storageCapacityKg || 5000,
            dailyCapacityKg: input.dailyCapacityKg || 1000,
            isApproved: false,
          },
        });
      }

      return created;
    }, { maxWait: 10000, timeout: 20000 });

    // Non-blocking email delivery (Gmail SMTP in prod/configured env, console fallback otherwise)
    emailService.sendWelcomeAndVerification(user.email, user.fullName, rawVerifyToken);

    await recordAuditLog({
      userId: user.id,
      action: 'USER_REGISTERED',
      entityType: 'User',
      entityId: user.id,
      ipAddress,
      details: { role: user.role, status: user.status },
    });

    return {
      user,
      requiresAdminApproval: input.role !== 'CONTRIBUTOR',
    };
  },

  async login(
    email: string,
    password: string,
    meta?: { userAgent?: string; ipAddress?: string }
  ) {
    const user = await prisma.user.findUnique({
      where: { email },
      include: {
        collector: { select: { id: true, isApproved: true, isAvailable: true } },
        recyclingCenter: { select: { id: true, isApproved: true, centerName: true } },
        profile: true,
      },
    });

    if (!user || user.deletedAt) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password.');
    }

    if (user.status === 'SUSPENDED' || user.status === 'DEACTIVATED') {
      throw new ForbiddenError('Your account has been suspended or deactivated.');
    }
    if (user.status === 'REJECTED') {
      throw new ForbiddenError(
        `Your operational registration was rejected.${user.rejectionReason ? ` Reason: ${user.rejectionReason}` : ''}`
      );
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await issueTokens(
      { id: user.id, role: user.role, email: user.email },
      meta
    );

    await recordAuditLog({
      userId: user.id,
      action: 'USER_LOGIN',
      entityType: 'User',
      entityId: user.id,
      ipAddress: meta?.ipAddress,
      userAgent: meta?.userAgent,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        role: user.role,
        status: user.status,
        emailVerified: user.emailVerified,
        referralCode: user.referralCode,
        collector: user.collector,
        recyclingCenter: user.recyclingCenter,
        profile: user.profile,
      },
      ...tokens,
    };
  },

  async refresh(rawToken: string, meta?: { userAgent?: string; ipAddress?: string }) {
    if (!rawToken) {
      throw new UnauthorizedError('Refresh token missing.');
    }

    const tokenHash = sha256(rawToken);
    const existing = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!existing || existing.revokedAt || existing.expiresAt < new Date()) {
      throw new UnauthorizedError('Refresh token is invalid or expired.');
    }

    if (existing.user.status === 'SUSPENDED' || existing.user.status === 'DEACTIVATED') {
      throw new ForbiddenError('Account is suspended.');
    }

    const newRawRefresh = generateSecureToken(40);
    const newHash = sha256(newRawRefresh);
    const newExpires = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    await prisma.$transaction([
      prisma.refreshToken.update({
        where: { id: existing.id },
        data: { revokedAt: new Date(), replacedBy: newHash },
      }),
      prisma.refreshToken.create({
        data: {
          userId: existing.userId,
          tokenHash: newHash,
          expiresAt: newExpires,
          userAgent: meta?.userAgent,
          ipAddress: meta?.ipAddress,
        },
      }),
    ]);

    const accessToken = signAccessToken({
      id: existing.user.id,
      role: existing.user.role,
      email: existing.user.email,
    });

    return { accessToken, refreshToken: newRawRefresh, expiresAt: newExpires };
  },

  async logout(rawToken?: string, userId?: string) {
    if (rawToken) {
      const tokenHash = sha256(rawToken);
      await prisma.refreshToken.updateMany({
        where: { tokenHash, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    if (userId) {
      await recordAuditLog({
        userId,
        action: 'USER_LOGOUT',
        entityType: 'User',
        entityId: userId,
      });
    }
  },

  async verifyEmail(rawToken: string) {
    const tokenHash = sha256(rawToken);
    const record = await prisma.emailVerificationToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestError('Invalid or expired verification token.');
    }

    await prisma.$transaction([
      prisma.emailVerificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: record.userId },
        data: {
          emailVerified: true,
          status: record.user.status === 'PENDING_VERIFICATION' ? 'ACTIVE' : record.user.status,
        },
      }),
    ]);

    return { verified: true };
  },

  async resendVerification(email: string) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || user.emailVerified) {
      return { sent: true };
    }

    const rawToken = generateSecureToken(24);
    await prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(rawToken),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
      },
    });

    emailService.sendWelcomeAndVerification(user.email, user.fullName, rawToken);

    return { sent: true };
  },

  async forgotPassword(email: string) {
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) {
      return { sent: true };
    }

    const resetToken = generateSecureToken(24);
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: sha256(resetToken),
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    emailService.sendPasswordReset(user.email, user.fullName, resetToken);

    return { sent: true };
  },

  async resetPassword(token: string, newPassword: string) {
    const tokenHash = sha256(token);
    const record = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestError('Invalid or expired reset token.');
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.$transaction([
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { reset: true };
  },

  async updateProfile(
    userId: string,
    data: {
      fullName?: string;
      phone?: string;
      department?: string;
      address?: string;
      city?: string;
      state?: string;
      postalCode?: string;
      preferredLang?: 'en' | 'te' | 'hi';
    }
  ) {
    const { fullName, phone, department, ...profileFields } = data;
    return prisma.$transaction(async (tx) => {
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
    });
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundError('User not found.');

    const match = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!match) throw new BadRequestError('Current password is incorrect.');

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    return { changed: true };
  },

  async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        role: true,
        status: true,
        emailVerified: true,
        referralCode: true,
        department: true,
        organization: { select: { id: true, name: true, code: true, type: true } },
        profile: true,
        collector: true,
        recyclingCenter: true,
        rewardWallet: true,
        createdAt: true,
      },
    });
    if (!user) throw new NotFoundError('User not found.');
    return user;
  },

  async listSessions(userId: string) {
    return prisma.refreshToken.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, userAgent: true, ipAddress: true, createdAt: true, expiresAt: true },
      orderBy: { createdAt: 'desc' },
    });
  },

  async revokeSession(userId: string, sessionId: string) {
    await prisma.refreshToken.updateMany({
      where: { id: sessionId, userId },
      data: { revokedAt: new Date() },
    });
    return { revoked: true };
  },
};
