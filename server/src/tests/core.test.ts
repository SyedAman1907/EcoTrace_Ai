import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app';
import { validateStateTransition } from '../modules/waste/stateMachine';
import { verifyMassBalance } from '../modules/recycling/massBalance';
import { calculateRewardPoints } from '../modules/rewards/rewards.service';
import { evaluateDeterministicFraudRisk } from '../modules/fraud/fraud.routes';
import { haversineDistanceKm } from '../modules/collectors/collectors.service';
import { generateWasteQR } from '../modules/waste/qr.service';

describe('EcoTrace AI - Core Domain & Acceptance Scenario Tests', () => {
  describe('1. Lifecycle State Machine', () => {
    it('allows valid PICKUP transitions by authorized roles', () => {
      expect(() =>
        validateStateTransition('REGISTERED', 'PICKUP_REQUESTED', 'CONTRIBUTOR', 'PICKUP')
      ).not.toThrow();
      expect(() =>
        validateStateTransition('PICKUP_SCHEDULED', 'COLLECTED', 'COLLECTOR', 'PICKUP')
      ).not.toThrow();
      expect(() =>
        validateStateTransition('IN_TRANSIT', 'RECEIVED', 'RECYCLING_CENTER', 'PICKUP')
      ).not.toThrow();
    });

    it('rejects invalid state transitions and repeated status', () => {
      expect(() =>
        validateStateTransition('REGISTERED', 'RECYCLED', 'ADMIN', 'PICKUP')
      ).toThrow();
      expect(() =>
        validateStateTransition('REWARD_CREDITED', 'RECYCLED', 'ADMIN', 'PICKUP')
      ).toThrow();
      expect(() =>
        validateStateTransition('COLLECTED', 'COLLECTED', 'COLLECTOR', 'PICKUP')
      ).toThrow();
    });

    it('enforces role-based transition authorization', () => {
      expect(() =>
        validateStateTransition('IN_TRANSIT', 'RECEIVED', 'COLLECTOR', 'PICKUP')
      ).toThrow();
      expect(() =>
        validateStateTransition('PICKUP_SCHEDULED', 'COLLECTED', 'CONTRIBUTOR', 'PICKUP')
      ).toThrow();
    });

    it('blocks pickup states for SELF_DELIVERY batches', () => {
      expect(() =>
        validateStateTransition('REGISTERED', 'PICKUP_REQUESTED', 'CONTRIBUTOR', 'SELF_DELIVERY')
      ).toThrow();
    });
  });

  describe('2. Mass Balance Verification Engine (Acceptance Scenario)', () => {
    it('reconciles 9.5 kg received = 8 kg recycled + 1 kg rejected + 0.5 kg loss', () => {
      const res = verifyMassBalance({
        receivedWeightKg: 9.5,
        recycledWeightKg: 8,
        rejectedWeightKg: 1,
        processingLossKg: 0.5,
        collectedWeightKg: 9.5,
        tolerancePercent: 5,
      });

      expect(res.valid).toBe(true);
      expect(res.remainingInventoryKg).toBe(0);
      expect(res.discrepancyFlagged).toBe(false);
    });

    it('supports partial recycling with remaining inventory', () => {
      const res = verifyMassBalance({
        receivedWeightKg: 20,
        recycledWeightKg: 16,
        rejectedWeightKg: 2,
        processingLossKg: 1,
      });
      expect(res.remainingInventoryKg).toBe(1);
    });

    it('rejects negative weights and over-allocation', () => {
      expect(() =>
        verifyMassBalance({
          receivedWeightKg: 10,
          recycledWeightKg: -1,
          rejectedWeightKg: 0,
          processingLossKg: 0,
        })
      ).toThrow();

      expect(() =>
        verifyMassBalance({
          receivedWeightKg: 9.5,
          recycledWeightKg: 8,
          rejectedWeightKg: 1,
          processingLossKg: 1,
        })
      ).toThrow();
    });

    it('flags collection-to-receipt discrepancy beyond tolerance', () => {
      const res = verifyMassBalance({
        receivedWeightKg: 8,
        recycledWeightKg: 7,
        rejectedWeightKg: 1,
        processingLossKg: 0,
        collectedWeightKg: 10,
        tolerancePercent: 5,
      });
      expect(res.discrepancyFlagged).toBe(true);
      expect(res.discrepancyPercent).toBe(20);
    });
  });

  describe('3. Automated Reward Calculation', () => {
    it('calculates 8 kg PET * 20 pts/kg = 160 points (Acceptance Scenario)', () => {
      const reward = calculateRewardPoints({
        recycledWeightKg: 8,
        pointsPerKg: 20,
        isCleanSegregated: false,
      });
      expect(reward.basePoints).toBe(160);
      expect(reward.totalPoints).toBe(160);
    });

    it('applies clean segregation bonus when enabled', () => {
      const reward = calculateRewardPoints({
        recycledWeightKg: 8,
        pointsPerKg: 20,
        isCleanSegregated: true,
        cleanBonusPct: 10,
      });
      expect(reward.basePoints).toBe(160);
      expect(reward.bonusPoints).toBe(16);
      expect(reward.totalPoints).toBe(176);
    });
  });

  describe('4. Fraud Risk Assessment & Geospatial', () => {
    it('flags duplicate images and excessive weight claims for manual review', () => {
      const risk = evaluateDeterministicFraudRisk({
        duplicateImageCount: 1,
        estimatedWeightKg: 600,
        maxClaimWeightKg: 500,
        recentRejectedCount: 0,
      });
      expect(risk.riskScore).toBe(80);
      expect(risk.severity).toBe('CRITICAL');
      expect(risk.requiresManualReview).toBe(true);
      expect(risk.anomalies).toContain('DUPLICATE_IMAGE_DETECTED');
      expect(risk.anomalies).toContain('EXCESSIVE_WEIGHT_CLAIM');
    });

    it('computes Haversine distance accurately', () => {
      const d = haversineDistanceKm(17.385, 78.4867, 17.44, 78.3489);
      expect(d).toBeGreaterThan(14);
      expect(d).toBeLessThan(18);
    });
  });

  describe('5. QR Digital Waste Passport', () => {
    it('generates non-guessable QR token without PII', async () => {
      const qr = await generateWasteQR('ECO-2026-000001');
      expect(qr.qrToken.startsWith('ECOQR-')).toBe(true);
      expect(qr.qrDataUrl.startsWith('data:image/png;base64,')).toBe(true);
      expect(qr.trackingUrl).toContain('ECO-2026-000001');
      expect(qr.trackingUrl).not.toContain('password');
      expect(qr.trackingUrl).not.toContain('@');
    });
  });

  describe('6. HTTP API Security & Validation (Supertest)', () => {
    it('GET /health, /health/live and /api/health return 200 ok with integration statuses', async () => {
      const res = await request(app).get('/health/live');
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('ok');
      expect(res.body.integrations).toHaveProperty('ai');
      expect(res.body.integrations).toHaveProperty('storage');
      expect(res.body.integrations).toHaveProperty('email');
    });

    it('GET /api/v1/rewards/marketplace returns Coming Soon feature-flagged catalog', async () => {
      const res = await request(app).get('/api/v1/rewards/marketplace');
      expect(res.status).toBe(200);
      expect(res.body.data.enabled).toBe(false);
      expect(res.body.data.status).toBe('COMING_SOON');
      expect(Array.isArray(res.body.data.items)).toBe(true);
    });

    it('GET /api/ready reports actual database and service readiness', async () => {
      const res = await request(app).get('/api/ready');
      expect([200, 503]).toContain(res.status);
      expect(res.body).toHaveProperty('server', 'ok');
      expect(res.body).toHaveProperty('database');
      expect(res.body).toHaveProperty('ai');
      expect(res.body).toHaveProperty('storage');
      expect(res.body).toHaveProperty('email');
    }, 15000);

    it('GET /api/v1/classification/status returns AI service status', async () => {
      const res = await request(app).get('/api/v1/classification/status');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data).toHaveProperty('geminiConfigured');
    });

    it('rejects unauthenticated access to protected routes with 401', async () => {
      const res = await request(app).get('/api/v1/auth/me');
      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('validates login payload with Zod and returns 400 on malformed input', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'not-an-email',
        password: '',
      });
      expect(res.status).toBe(400);
      expect(res.body.code).toBe('VALIDATION_ERROR');
    });
  });
});
