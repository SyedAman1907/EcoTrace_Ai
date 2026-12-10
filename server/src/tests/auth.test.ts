import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app';
import { registerSchema } from '../modules/auth/auth.schema';

describe('Authentication Validation & Error Handling', () => {
  it('accepts valid CONTRIBUTOR registration without phone or with empty phone', () => {
    const parsed = registerSchema.safeParse({
      fullName: 'Aarav Sharma',
      email: '  AARAV@Example.COM ',
      password: 'Password123',
      phone: '',
      role: 'CONTRIBUTOR',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.email).toBe('aarav@example.com');
      expect(parsed.data.phone).toBeUndefined();
      expect(parsed.data.role).toBe('CONTRIBUTOR');
    }
  });

  it('accepts `name` alias for fullName', () => {
    const parsed = registerSchema.safeParse({
      name: 'Priya Patel',
      email: 'priya@example.com',
      password: 'Password123',
      role: 'CONTRIBUTOR',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.fullName).toBe('Priya Patel');
    }
  });

  it('rejects public ADMIN registration', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Rogue Admin',
      email: 'admin2@example.com',
      password: 'Password123',
      role: 'ADMIN',
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('returns 400 with field-specific messages on weak password or invalid email', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Test User',
      email: 'invalid-email',
      password: 'weak',
      role: 'CONTRIBUTOR',
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(res.body.details)).toBe(true);
    expect(res.body.details.length).toBeGreaterThanOrEqual(2);
  });

  it('handles async database errors cleanly via errorHandler without crashing (503 when DB unreachable)', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Valid Contributor',
      email: 'valid.contributor@example.com',
      password: 'Password123',
      role: 'CONTRIBUTOR',
    });
    // When PostgreSQL is live, this returns 201 (or 409 if duplicate).
    // When PostgreSQL is offline, errorHandler returns structured 503 JSON instead of unhandled rejection/500.
    expect([201, 409, 503]).toContain(res.status);
    expect(res.body).toHaveProperty('message');
  }, 15000);

  it('exposes /api/auth/register and /api/admin/pending-users aliases', async () => {
    const authRes = await request(app).post('/api/auth/register').send({
      fullName: 'Alias Test',
      email: 'bad-email',
      password: 'weak',
    });
    expect(authRes.status).toBe(400);

    const adminRes = await request(app).get('/api/admin/pending-users');
    expect(adminRes.status).toBe(401);
  });
});
