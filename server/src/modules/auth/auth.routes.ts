import { Router } from 'express';
import { z } from 'zod';
import { authController } from './auth.controller';
import { authenticate } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import {
  loginLimiter,
  passwordResetLimiter,
  registerLimiter,
} from '../../middleware/rateLimiter';
import {
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from './auth.schema';

const router = Router();

router.post('/register', registerLimiter, validate({ body: registerSchema }), authController.register);
router.post('/login', loginLimiter, validate({ body: loginSchema }), authController.login);
router.post('/refresh', validate({ body: refreshSchema }), authController.refresh);
router.post('/logout', authController.logout);
router.post('/verify-email', validate({ body: verifyEmailSchema }), authController.verifyEmail);
router.post(
  '/resend-verification',
  passwordResetLimiter,
  validate({ body: z.object({ email: z.string().trim().toLowerCase().email() }) }),
  authController.resendVerification
);
router.post('/forgot-password', passwordResetLimiter, validate({ body: forgotPasswordSchema }), authController.forgotPassword);
router.post('/reset-password', validate({ body: resetPasswordSchema }), authController.resetPassword);
router.get('/me', authenticate, authController.me);
router.patch(
  '/profile',
  authenticate,
  validate({
    body: z.object({
      fullName: z.string().min(2).max(120).optional(),
      phone: z.string().min(7).max(20).optional(),
      city: z.string().max(100).optional(),
      state: z.string().max(100).optional(),
      address: z.string().max(300).optional(),
      preferredLang: z.enum(['en', 'te', 'hi']).optional(),
    }),
  }),
  authController.updateProfile
);
router.patch(
  '/change-password',
  authenticate,
  validate({
    body: z.object({
      currentPassword: z.string().min(1),
      newPassword: z.string().min(8).regex(/[A-Z]/).regex(/[0-9]/),
    }),
  }),
  authController.changePassword
);
router.get('/sessions', authenticate, authController.sessions);
router.delete('/sessions/:sessionId', authenticate, authController.revokeSession);

export default router;
