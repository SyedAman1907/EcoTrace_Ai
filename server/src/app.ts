import 'express-async-errors';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import fs from 'fs';
import path from 'path';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { swaggerSpec } from './config/swagger';
import { errorHandler } from './middleware/errorHandler';
import { generalApiLimiter } from './middleware/rateLimiter';
import { requestContextAndLogger } from './middleware/requestLogger';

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
import facilityRoutes from './modules/facilities/facilities.routes';
import fleetRoutes from './modules/fleet/fleet.routes';
import regenerationRoutes from './modules/regeneration/regeneration.routes';
import partnershipRoutes from './modules/partnerships/partnerships.routes';

const app = express();
app.set('trust proxy', 1);
app.use(requestContextAndLogger);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'cross-origin' },
    contentSecurityPolicy:
      env.NODE_ENV === 'production'
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", "'unsafe-inline'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
              fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
              imgSrc: [
                "'self'",
                'data:',
                'blob:',
                'https://res.cloudinary.com',
                'https://*.tile.openstreetmap.org',
                'https://*.basemaps.cartocdn.com',
                'https://maps.geoapify.com',
                'https://api.maptiler.com',
                'https://unpkg.com',
              ],
              connectSrc: [
                "'self'",
                'wss:',
                'ws:',
                'https://nominatim.openstreetmap.org',
                'https://overpass-api.de',
                'https://router.project-osrm.org',
                'https://res.cloudinary.com',
              ],
            },
          }
        : false,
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

// Rate limiting (general authenticated/public API baseline)
app.use('/api/', generalApiLimiter);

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
app.get('/health/live', healthHandler);
app.get('/api/health', healthHandler);
app.get('/ready', readyHandler);
app.get('/health/ready', readyHandler);
app.get('/api/ready', readyHandler);

// Server-side feature flags for upcoming hardware & commercial integrations
app.get('/api/v1/system/features', (_req, res) => {
  res.json({
    success: true,
    data: {
      ecorewardsMarketplace: process.env.FEATURE_ECOREWARDS_MARKETPLACE === 'true',
      bluetoothScales: process.env.FEATURE_BLUETOOTH_SCALES === 'true',
      iotBins: process.env.FEATURE_IOT_BINS === 'true',
      reverseVendingMachines: process.env.FEATURE_RVM === 'true',
      commercialSubscriptions: process.env.FEATURE_SUBSCRIPTIONS === 'true',
    },
  });
});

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
app.use('/api/v1/facilities', facilityRoutes);
app.use('/api/v1/fleet', fleetRoutes);
app.use('/api/v1/regeneration', regenerationRoutes);
app.use('/api/v1/partnerships', partnershipRoutes);

// /api/* aliases for /api/auth/* and /api/admin/*
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);

// JSON 404 for unknown API routes
app.use('/api', (_req, res) => {
  res.status(404).json({
    success: false,
    code: 'NOT_FOUND',
    message: 'API route not found',
  });
});

// Serve compiled React frontend in unified single-service deployment
const clientDistDir = [
  path.resolve(__dirname, '../public'),
  path.resolve(__dirname, '../../client/dist'),
].find((dir) => fs.existsSync(path.join(dir, 'index.html')));

if (env.NODE_ENV === 'production' && !clientDistDir) {
  throw new Error(
    'Production frontend build is missing (expected ../public/index.html or ../../client/dist/index.html).'
  );
}

if (clientDistDir) {
  app.use(express.static(clientDistDir, { maxAge: '1d', index: false }));
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/health') ||
      req.path.startsWith('/ready') ||
      req.path.startsWith('/socket.io') ||
      Boolean(path.extname(req.path))
    ) {
      return next();
    }
    return res.sendFile(path.join(clientDistDir, 'index.html'));
  });
}

app.use(errorHandler);

export default app;
