import { Request, Response } from 'express';
import { authService } from './auth.service';
import { sendSuccess } from '../../utils/response';
import { env } from '../../config/env';

const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: 7 * 24 * 60 * 60 * 1000,
};

export const authController = {
  async register(req: Request, res: Response) {
    const result = await authService.register(req.body, req.ip);
    return sendSuccess(
      res,
      result,
      result.requiresAdminApproval
        ? 'Account created and awaiting administrator approval.'
        : 'Registration successful. Please verify your email.',
      201
    );
  },

  async login(req: Request, res: Response) {
    const result = await authService.login(req.body.email, req.body.password, {
      userAgent: req.get('user-agent'),
      ipAddress: req.ip,
    });
    res.cookie('refreshToken', result.refreshToken, REFRESH_COOKIE_OPTIONS);
    return sendSuccess(res, result, 'Login successful');
  },

  async refresh(req: Request, res: Response) {
    const rawToken = req.body.refreshToken || req.cookies?.refreshToken;
    const result = await authService.refresh(rawToken, {
      userAgent: req.get('user-agent'),
      ipAddress: req.ip,
    });
    res.cookie('refreshToken', result.refreshToken, REFRESH_COOKIE_OPTIONS);
    return sendSuccess(res, result, 'Token refreshed');
  },

  async logout(req: Request, res: Response) {
    const rawToken = req.body.refreshToken || req.cookies?.refreshToken;
    await authService.logout(rawToken, req.user?.userId);
    res.clearCookie('refreshToken');
    return sendSuccess(res, { loggedOut: true }, 'Logged out successfully');
  },

  async verifyEmail(req: Request, res: Response) {
    const result = await authService.verifyEmail(req.body.token);
    return sendSuccess(res, result, 'Email verified successfully');
  },

  async resendVerification(req: Request, res: Response) {
    const result = await authService.resendVerification(req.body.email);
    return sendSuccess(res, result, 'If your email is unverified, a new verification link has been sent.');
  },

  async forgotPassword(req: Request, res: Response) {
    const result = await authService.forgotPassword(req.body.email);
    return sendSuccess(res, result, 'If an account exists, a reset link has been sent.');
  },

  async resetPassword(req: Request, res: Response) {
    const result = await authService.resetPassword(req.body.token, req.body.newPassword);
    return sendSuccess(res, result, 'Password reset successful');
  },

  async me(req: Request, res: Response) {
    const user = await authService.getMe(req.user!.userId);
    return sendSuccess(res, user);
  },

  async updateProfile(req: Request, res: Response) {
    const profile = await authService.updateProfile(req.user!.userId, req.body);
    return sendSuccess(res, profile, 'Profile updated successfully');
  },

  async changePassword(req: Request, res: Response) {
    const result = await authService.changePassword(
      req.user!.userId,
      req.body.currentPassword,
      req.body.newPassword
    );
    return sendSuccess(res, result, 'Password changed successfully');
  },

  async sessions(req: Request, res: Response) {
    const list = await authService.listSessions(req.user!.userId);
    return sendSuccess(res, list);
  },

  async revokeSession(req: Request, res: Response) {
    const result = await authService.revokeSession(req.user!.userId, String(req.params.sessionId));
    return sendSuccess(res, result, 'Session revoked');
  },
};
