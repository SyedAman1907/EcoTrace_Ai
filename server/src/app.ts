import 'express-async-errors';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import morgan from 'morgan';
import path from 'path';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { swaggerSpec } from './config/swagger';
import { errorHandler } from './middleware/errorHandler';

// Routes
import authRoutes from './modules/auth/auth.routes';
import userRoutes from './modules/users/users.routes';
import wasteRoutes from './modules/waste/waste.routes';
import classificationRoutes from './modules/classification/classification.routes';
import collectorRoutes from './modules/collectors/collectors.routes';
import pickupRoutes from './modules/pickups/pickups.routes';
import recyclingRoutes from './modules/recycling/recycling.routes';
import rewardRoutes from './modules/rewards/rewards.routes';
import fraudRoutes from './modules/fraud/fraud.routes';
import analyticsRoutes from './modules/analytics/analytics.routes';
import challengeRoutes from './modules/challenges/challenges.routes';
import notificationRoutes from './modules/notifications/notifications.routes';
import reportRoutes from './modules/reports/reports.routes';
import adminRoutes from './modules/admin/admin.routes';

const app = express();

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

const allowedOrigins = env.CORS_ORIGINS.split(',').map((o) => o.trim());
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Not allowed by CORS'));
      }
    },
    credentials: true,
  })
);

app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(cookieParser());

if (env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', apiLimiter);

// Static fallback uploads
app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

// Health & Readiness endpoints
const healthHandler = (_req: express.Request, res: express.Response) => {
  const aiConfigured = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY !== 'your_gemini_api_key_here');
  const storageConfigured = Boolean(
    env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
  );
  const emailConfigured = Boolean(env.SMTP_HOST);

  res.json({
    status: 'ok',
    service: 'ecotrace-ai-server',
    timestamp: new Date().toISOString(),
    integrations: {
      ai: {
        configured: aiConfigured,
        mode: aiConfigured ? 'GEMINI_VISION' : 'MANUAL_FALLBACK',
      },
      storage: {
        configured: storageConfigured,
        mode: storageConfigured ? 'CLOUDINARY' : 'LOCAL_DISK',
      },
      email: {
        configured: emailConfigured,
        mode: emailConfigured ? 'SMTP' : 'CONSOLE_FALLBACK',
      },
    },
  });
};

const readyHandler = async (_req: express.Request, res: express.Response) => {
  const aiConfigured = Boolean(env.GEMINI_API_KEY && env.GEMINI_API_KEY !== 'your_gemini_api_key_here');
  const storageConfigured = Boolean(
    env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET
  );
  const emailConfigured = Boolean(env.SMTP_HOST);

  let dbConnected = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbConnected = true;
  } catch {
    dbConnected = false;
  }

  const payload = {
    status: dbConnected ? 'ready' : 'not_ready',
    server: 'ok',
    database: dbConnected ? 'connected' : 'disconnected',
    ai: aiConfigured ? 'GEMINI_VISION' : 'MANUAL_FALLBACK',
    storage: storageConfigured ? 'CLOUDINARY' : 'LOCAL_DISK',
    email: emailConfigured ? 'SMTP' : 'CONSOLE_FALLBACK',
  };

  return res.status(dbConnected ? 200 : 503).json(payload);
};

app.get('/health', healthHandler);
app.get('/api/health', healthHandler);
app.get('/ready', readyHandler);
app.get('/api/ready', readyHandler);

// Swagger OpenAPI docs
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

// API v1 routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/waste', wasteRoutes);
app.use('/api/v1/classification', classificationRoutes);
app.use('/api/v1/collectors', collectorRoutes);
app.use('/api/v1/pickups', pickupRoutes);
app.use('/api/v1/recycling', recyclingRoutes);
app.use('/api/v1/rewards', rewardRoutes);
app.use('/api/v1/fraud', fraudRoutes);
app.use('/api/v1/analytics', analyticsRoutes);
app.use('/api/v1/challenges', challengeRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/reports', reportRoutes);

// /api/* aliases for /api/auth/* and /api/admin/*
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);

app.use(errorHandler);

export default app;
