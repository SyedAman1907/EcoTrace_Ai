import { afterAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../app';
import { prisma } from '../config/prisma';
import { env } from '../config/env';

// Minimal valid 1x1 PNG buffer for real Cloudinary + Multer upload test
const TINY_PNG_BUFFER = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

describe('EcoTrace AI - Live End-to-End Acceptance Scenario', () => {
  const runId = Date.now();
  const contributorEmail = `e2e.contrib.${runId}@ecotrace.test`;
  const collectorEmail = `e2e.collect.${runId}@ecotrace.test`;
  const recyclerEmail = `e2e.recycle.${runId}@ecotrace.test`;

  const createdUserIds: string[] = [];
  let contributorToken = '';
  let collectorToken = '';
  let recyclerToken = '';
  let adminToken = '';

  let batchId = '';
  let batchNumber = '';
  let qrToken = '';
  let pickupRequestId = '';
  let collectorId = '';
  let centerId = '';
  let certificateNumber = '';

  afterAll(async () => {
    // Clean up only the E2E test records created in this run
    if (batchId) {
      await prisma.certificate.deleteMany({ where: { wasteBatchId: batchId } });
      await prisma.environmentalImpact.deleteMany({ where: { wasteBatchId: batchId } });
      await prisma.rewardTransaction.deleteMany({ where: { wasteBatchId: batchId } });
      await prisma.recyclingRecord.deleteMany({ where: { wasteBatchId: batchId } });
      await prisma.deliveryRecord.deleteMany({ where: { wasteBatchId: batchId } });
      await prisma.collectionRecord.deleteMany({ where: { wasteBatchId: batchId } });
      await prisma.wasteBatch.deleteMany({ where: { id: batchId } });
    }
    if (centerId) {
      await prisma.recyclingInventory.deleteMany({ where: { recyclingCenterId: centerId } });
      await prisma.recyclingCenter.deleteMany({ where: { id: centerId } });
    }
    if (collectorId) {
      await prisma.collector.deleteMany({ where: { id: collectorId } });
    }
    if (createdUserIds.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
    await prisma.$disconnect();
  }, 30000);

  it('1. Registers Contributor, Collector, and Recycling Center & logs in Admin', async () => {
    const contribReg = await request(app).post('/api/auth/register').send({
      fullName: 'E2E Contributor',
      email: contributorEmail,
      password: 'Password123!',
      role: 'CONTRIBUTOR',
    });
    expect(contribReg.status).toBe(201);
    createdUserIds.push(contribReg.body.data.user.id);

    const contribLogin = await request(app).post('/api/auth/login').send({
      email: contributorEmail,
      password: 'Password123!',
    });
    expect(contribLogin.status).toBe(200);
    contributorToken = contribLogin.body.data.accessToken;

    const collectReg = await request(app).post('/api/auth/register').send({
      fullName: 'E2E Collector',
      email: collectorEmail,
      password: 'Password123!',
      role: 'COLLECTOR',
      vehicleType: 'Electric Van',
      serviceArea: 'Hyderabad',
      maxCapacityKg: 250,
    });
    expect(collectReg.status).toBe(201);
    const collectUserId = collectReg.body.data.user.id;
    createdUserIds.push(collectUserId);

    const recyclerReg = await request(app).post('/api/auth/register').send({
      fullName: 'E2E Recycler',
      email: recyclerEmail,
      password: 'Password123!',
      role: 'RECYCLING_CENTER',
      centerName: `E2E Hub ${runId}`,
      registrationNumber: `REG-${runId}`,
      address: 'Plot 12, Eco Park',
      city: 'Hyderabad',
      state: 'Telangana',
    });
    expect(recyclerReg.status).toBe(201);
    const recyclerUserId = recyclerReg.body.data.user.id;
    createdUserIds.push(recyclerUserId);

    const adminLogin = await request(app).post('/api/auth/login').send({
      email: env.ADMIN_EMAIL || 'admin@ecotrace.ai',
      password: env.ADMIN_PASSWORD || 'Admin@EcoTrace2026!',
    });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;

    // Approve collector and recycling center
    const approveCol = await request(app)
      .patch(`/api/admin/users/${collectUserId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveCol.status).toBe(200);

    const approveRec = await request(app)
      .patch(`/api/admin/users/${recyclerUserId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(approveRec.status).toBe(200);

    const collectLogin = await request(app).post('/api/auth/login').send({
      email: collectorEmail,
      password: 'Password123!',
    });
    collectorToken = collectLogin.body.data.accessToken;
    collectorId = collectLogin.body.data.user.collector.id;

    const recyclerLogin = await request(app).post('/api/auth/login').send({
      email: recyclerEmail,
      password: 'Password123!',
    });
    recyclerToken = recyclerLogin.body.data.accessToken;
    centerId = recyclerLogin.body.data.user.recyclingCenter.id;
  }, 60000);

  it('2. Uploads image to Cloudinary, runs Gemini triage, registers 10 kg PET, and generates QR', async () => {
    const res = await request(app)
      .post('/api/v1/waste')
      .set('Authorization', `Bearer ${contributorToken}`)
      .attach('images', TINY_PNG_BUFFER, 'bottle.png')
      .field('title', 'E2E PET Bottles')
      .field('plasticCode', 'PET')
      .field('estimatedWeightKg', '10')
      .field('deliveryMode', 'PICKUP')
      .field('pickupAddress', '101 Green Avenue')
      .field('pickupCity', 'Hyderabad');

    expect(res.status).toBe(201);
    const batch = res.body.data.batch;
    batchId = batch.id;
    batchNumber = batch.batchNumber;
    qrToken = batch.qrCode.qrToken;
    expect(batchNumber.startsWith('ECO-')).toBe(true);
    expect(qrToken.startsWith('ECOQR-')).toBe(true);

    // Verify Cloudinary image stored in PostgreSQL
    const imgs = await prisma.wasteImage.findMany({ where: { wasteBatchId: batchId } });
    expect(imgs.length).toBe(1);
    expect(imgs[0].imageUrl).toContain('res.cloudinary.com');

    const pickup = await prisma.pickupRequest.findUnique({ where: { wasteBatchId: batchId } });
    expect(pickup).not.toBeNull();
    pickupRequestId = pickup!.id;
  }, 60000);

  it('3. Assigns collector, scans QR, verifies 9.5 kg, delivers, and verifies 8 kg recycled + 160 pts + certificate', async () => {
    const assignRes = await request(app)
      .post('/api/v1/collectors/assign')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ pickupRequestId, collectorId });
    expect(assignRes.status).toBe(201);
    const assignmentId = assignRes.body.data.id;

    const acceptRes = await request(app)
      .post(`/api/v1/collectors/assignments/${assignmentId}/respond`)
      .set('Authorization', `Bearer ${collectorToken}`)
      .send({ accept: true });
    expect(acceptRes.status).toBe(200);

    const scanRes = await request(app)
      .post('/api/v1/waste/scan-qr')
      .set('Authorization', `Bearer ${collectorToken}`)
      .send({ qrToken });
    expect(scanRes.status).toBe(200);
    expect(scanRes.body.data.batchNumber).toBe(batchNumber);

    const collectRes = await request(app)
      .post(`/api/v1/collectors/collect/${batchId}`)
      .set('Authorization', `Bearer ${collectorToken}`)
      .send({ verifiedCategory: 'PET', measuredWeightKg: 9.5 });
    expect(collectRes.status).toBe(201);

    const dispatchRes = await request(app)
      .post(`/api/v1/collectors/dispatch/${batchId}`)
      .set('Authorization', `Bearer ${collectorToken}`)
      .send({ recyclingCenterId: centerId });
    expect(dispatchRes.status).toBe(200);

    const receiveRes = await request(app)
      .post(`/api/v1/recycling/receive/${batchId}`)
      .set('Authorization', `Bearer ${recyclerToken}`)
      .send({ receivedWeightKg: 9.5, confirmedCategory: 'PET', accept: true });
    expect(receiveRes.status).toBe(200);

    const verifyRes = await request(app)
      .post(`/api/v1/recycling/verify/${batchId}`)
      .set('Authorization', `Bearer ${recyclerToken}`)
      .send({
        confirmedCategory: 'PET',
        recycledWeightKg: 8,
        rejectedWeightKg: 1,
        processingLossKg: 0.5,
      });
    expect(verifyRes.status).toBe(201);
    expect(verifyRes.body.data.massBalance.remainingInventoryKg).toBe(0);
    expect(verifyRes.body.data.rewardResult.pointsCredited).toBe(160);
    expect(verifyRes.body.data.certificate.certificateNumber).toMatch(/^CERT-/);
    certificateNumber = verifyRes.body.data.certificate.certificateNumber;

    // Repeated verification must NOT issue duplicate rewards
    const duplicateVerify = await request(app)
      .post(`/api/v1/recycling/verify/${batchId}`)
      .set('Authorization', `Bearer ${recyclerToken}`)
      .send({
        confirmedCategory: 'PET',
        recycledWeightKg: 8,
        rejectedWeightKg: 1,
        processingLossKg: 0.5,
      });
    expect(duplicateVerify.status).toBe(400);

    // Verify wallet balance is exactly 160
    const walletRes = await request(app)
      .get('/api/v1/rewards/wallet')
      .set('Authorization', `Bearer ${contributorToken}`);
    expect(Number(walletRes.body.data.balancePoints)).toBe(160);

    // Verify public certificate endpoint
    const certRes = await request(app).get(`/api/v1/reports/certificates/verify/${certificateNumber}`);
    expect(certRes.status).toBe(200);
    expect(Number(certRes.body.data.recycledWeightKg)).toBe(8);
  }, 90000);
});
