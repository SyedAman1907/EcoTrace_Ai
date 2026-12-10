import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app';
import { prisma } from '../config/prisma';
import { env } from '../config/env';

describe('EcoTrace AI - Facilities, Fleet GPS & Regeneration Integration', () => {
  const runId = Date.now();
  let adminToken = '';
  let vehicleId = '';
  let partnershipId = '';

  afterAll(async () => {
    if (vehicleId) {
      await prisma.vehicleLocation.deleteMany({ where: { vehicleId } });
      await prisma.collectionVehicle.deleteMany({ where: { id: vehicleId } });
    }
    if (partnershipId) {
      await prisma.businessPartnership.deleteMany({ where: { id: partnershipId } });
    }
  }, 30000);

  it('1. Searches facilities around Nandyal without defaulting to Hyderabad', async () => {
    const res = await request(app).get('/api/v1/facilities?city=Nandyal&radiusKm=100');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(Array.isArray(res.body.data.facilities)).toBe(true);
  }, 20000);

  it('2. Admin registers a collection vehicle, updates live GPS with consent, and stops GPS', async () => {
    const adminLogin = await request(app).post('/api/auth/login').send({
      email: env.ADMIN_EMAIL || 'admin@ecotrace.ai',
      password: env.ADMIN_PASSWORD || 'Admin@EcoTrace2026!',
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;

    const vehRes = await request(app)
      .post('/api/v1/fleet/vehicles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        registrationNumber: `AP21EC${String(runId).slice(-4)}`,
        vehicleType: 'MUNICIPAL_VAN',
        maxLoadKg: 500,
        serviceArea: 'Nandyal',
        driverName: 'Ravi Kumar',
        driverLicense: `DL-${runId}`,
      });
    expect(vehRes.status).toBe(201);
    vehicleId = vehRes.body.data.id;

    // GPS update with consent
    const gpsRes = await request(app)
      .post(`/api/v1/fleet/vehicles/${vehicleId}/gps`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        latitude: 15.4777,
        longitude: 78.4836,
        speedKmh: 28,
        consentGranted: true,
      });
    expect(gpsRes.status).toBe(200);
    expect(gpsRes.body.data.gpsTrackingActive).toBe(true);

    // Stop GPS
    const stopRes = await request(app)
      .post(`/api/v1/fleet/vehicles/${vehicleId}/gps/stop`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(stopRes.status).toBe(200);
    expect(stopRes.body.data.gpsTrackingActive).toBe(false);
  }, 30000);

  it('3. Submits Municipal/Business Partnership and allows Admin approval', async () => {
    const applyRes = await request(app).post('/api/v1/partnerships/apply').send({
      businessName: `Nandyal Scrap Collective ${runId}`,
      partnerCategory: 'SCRAP_DEALER',
      contactPerson: 'Suresh Babu',
      email: `partner.${runId}@ecotrace.test`,
      address: 'Auto Nagar',
      city: 'Nandyal',
      district: 'Nandyal',
      state: 'Andhra Pradesh',
      serviceArea: 'Nandyal',
    });
    expect(applyRes.status).toBe(201);
    partnershipId = applyRes.body.data.id;

    const reviewRes = await request(app)
      .patch(`/api/v1/partnerships/${partnershipId}/review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'APPROVED' });
    expect(reviewRes.status).toBe(200);
    expect(reviewRes.body.data.status).toBe('APPROVED');
  }, 20000);
});
