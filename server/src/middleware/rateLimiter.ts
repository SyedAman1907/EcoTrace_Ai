import rateLimit from 'express-rate-limit';
import { Request, Response } from 'express';

function createLimiter(options: {
  windowMs: number;
  max: number;
  message: string;
  keyGenerator?: (req: Request) => string;
  skipSuccessfulRequests?: boolean;
}) {
  return rateLimit({
    windowMs: options.windowMs,
    max: options.max,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: options.skipSuccessfulRequests ?? false,
    keyGenerator: options.keyGenerator ?? ((req) => req.user?.userId || req.ip || 'anonymous'),
    handler: (_req: Request, res: Response) => {
      const retryAfterSec = Math.ceil(options.windowMs / 1000);
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        code: 'RATE_LIMITED',
        message: options.message,
        retryAfterSeconds: retryAfterSec,
      });
    },
  });
}

export const generalApiLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: 'Too many requests. Please wait a few minutes before trying again.',
});

export const loginLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  max: 5,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${String(req.body?.email || '').toLowerCase()}:${req.ip}`,
  message: 'Too many failed login attempts. Please wait 15 minutes before trying again.',
});

export const registerLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 5,
  keyGenerator: (req) => req.ip || 'anonymous',
  message: 'Too many registration attempts from this IP. Please try again later.',
});

export const passwordResetLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 3,
  keyGenerator: (req) => `${String(req.body?.email || '').toLowerCase()}:${req.ip}`,
  message: 'Too many password reset requests. Please try again in an hour.',
});

export const aiClassifyLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 10,
  message: 'AI classification rate limit reached (10/min). Please wait a moment.',
});

export const imageUploadLimiter = createLimiter({
  windowMs: 10 * 60 * 1000,
  max: 20,
  message: 'Image upload limit reached. Please try again shortly.',
});

export const reportExportLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 5,
  message: 'Report export rate limit reached (5/min). Please wait a moment.',
});

export const publicTrackLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 60,
  keyGenerator: (req) => req.ip || 'anonymous',
  message: 'Too many tracking lookups. Please wait a minute.',
});

export const facilityDiscoveryLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 10,
  message: 'Facility discovery rate limit reached. Please wait a minute.',
});

export const gpsUpdateLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 30,
  keyGenerator: (req) => `gps:${req.params?.id || req.user?.userId || req.ip}`,
  message: 'GPS update rate limit reached.',
});

export const chatbotLimiter = createLimiter({
  windowMs: 60 * 1000,
  max: 10,
  message: 'Chatbot rate limit reached (10/min). Please wait a moment.',
});
