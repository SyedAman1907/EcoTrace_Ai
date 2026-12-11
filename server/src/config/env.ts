import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });
dotenv.config();

const rawEnv = {
  ...process.env,
  JWT_ACCESS_SECRET:
    process.env.JWT_SECRET ||
    process.env.JWT_ACCESS_SECRET ||
    'dev_access_secret_change_in_production_ecotrace_2026',
  JWT_REFRESH_SECRET:
    process.env.JWT_REFRESH_SECRET ||
    'dev_refresh_secret_change_in_production_ecotrace_2026',
  JWT_ACCESS_EXPIRES_IN:
    process.env.ACCESS_TOKEN_EXPIRY || process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  JWT_REFRESH_EXPIRES_IN:
    process.env.REFRESH_TOKEN_EXPIRY || process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  SMTP_PASS: process.env.SMTP_PASSWORD || process.env.SMTP_PASS || '',
};

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(5000),
  CLIENT_URL: z.string().default('http://localhost:5173'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  DATABASE_URL: z
    .string()
    .default('postgresql://postgres:postgres_dev_password@localhost:5432/ecotrace_ai?schema=public'),
  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  ADMIN_NAME: z.string().optional().default(''),
  ADMIN_EMAIL: z.string().optional().default(''),
  ADMIN_PASSWORD: z.string().optional().default(''),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-3.8-flash'),
  AI_TIMEOUT_MS: z.coerce.number().default(15000),
  AI_MAX_RETRIES: z.coerce.number().default(2),
  CLOUDINARY_CLOUD_NAME: z.string().optional().default(''),
  CLOUDINARY_API_KEY: z.string().optional().default(''),
  CLOUDINARY_API_SECRET: z.string().optional().default(''),
  REDIS_URL: z.string().optional().default(''),
  SMTP_HOST: z.string().optional().default(''),
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: z.string().default('false'),
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  SMTP_FROM: z.string().default('EcoTrace AI <noreply@ecotrace.ai>'),
  MASS_BALANCE_TOLERANCE_PERCENT: z.coerce.number().default(5),
  MAX_CLAIM_WEIGHT_KG: z.coerce.number().default(500),
});

const parsed = envSchema.safeParse(rawEnv);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
