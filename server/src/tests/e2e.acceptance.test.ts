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
  let qrTrackingUrl = '';
  let pickupRequestId = '';
  let collectorId = '';
  let centerId = '';
  let certificateNumber = '';

  afterAll(async () => {
    const userBatches = createdUserIds.length
      ? await prisma.wasteBatch.findMany({
          where: { contributorId: { in: createdUserIds } },
          select: { id: true },
        })
      : [];
    const batchIdsToClean = Array.from(
      new Set([...(batchId ? [batchId] : []), ...userBatches.map((b) => b.id)])
    );
    if (batchIdsToClean.length > 0) {
      await prisma.certificate.deleteMany({ where: { wasteBatchId: { in: batchIdsToClean } } });
      await prisma.environmentalImpact.deleteMany({ where: { wasteBatchId: { in: batchIdsToClean } } });
      await prisma.rewardTransaction.deleteMany({ where: { wasteBatchId: { in: batchIdsToClean } } });
      await prisma.recyclingRecord.deleteMany({ where: { wasteBatchId: { in: batchIdsToClean } } });
      await prisma.deliveryRecord.deleteMany({ where: { wasteBatchId: { in: batchIdsToClean } } });
      await prisma.collectionRecord.deleteMany({ where: { wasteBatchId: { in: batchIdsToClean } } });
      await prisma.wasteBatch.deleteMany({ where: { id: { in: batchIdsToClean } } });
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
  }, 30000);

  it('1. Registers Contributor (with Nandyal profile), Collector, and Recycling Center & logs in Admin', async () => {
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

    // Save Nandyal as profile location
    const profileRes = await request(app)
      .patch('/api/v1/users/profile')
      .set('Authorization', `Bearer ${contributorToken}`)
      .send({
        address: '12-45 Gandhi Road',
        city: 'Nandyal',
        district: 'Nandyal',
        state: 'Andhra Pradesh',
        postalCode: '518501',
      });
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.city).toBe('Nandyal');

    const collectReg = await request(app).post('/api/auth/register').send({
      fullName: 'E2E Collector',
      email: collectorEmail,
      password: 'Password123!',
      role: 'COLLECTOR',
      vehicleType: 'Electric Van',
      serviceArea: 'Nandyal',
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
      centerName: `E2E Nandyal Hub ${runId}`,
      registrationNumber: `REG-${runId}`,
      address: 'Industrial Estate',
      city: 'Nandyal',
      state: 'Andhra Pradesh',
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

  it('2. Uploads image to Cloudinary, registers 10 kg PET in Nandyal, and generates scannable URL QR', async () => {
    const res = await request(app)
      .post('/api/v1/waste')
      .set('Authorization', `Bearer ${contributorToken}`)
      .attach('images', TINY_PNG_BUFFER, 'bottle.png')
      .field('title', 'E2E Nandyal PET Bottles')
      .field('plasticCode', 'PET')
      .field('estimatedWeightKg', '10')
      .field('deliveryMode', 'PICKUP')
      .field('pickupAddress', '12-45 Gandhi Road')
      .field('pickupCity', 'Nandyal')
      .field('pickupDistrict', 'Nandyal')
      .field('pickupState', 'Andhra Pradesh')
      .field('pickupPostalCode', '518501');

    expect(res.status).toBe(201);
    const batch = res.body.data.batch;
    batchId = batch.id;
    batchNumber = batch.batchNumber;
    qrToken = batch.qrCode.qrToken;
    qrTrackingUrl = `${env.CLIENT_URL}/track/${encodeURIComponent(batchNumber)}?t=${encodeURIComponent(qrToken)}`;

    // Verify Admin sees Nandyal in pickup requests
    const pickupsRes = await request(app)
      .get('/api/v1/pickups')
      .set('Authorization', `Bearer ${adminToken}`);
    const matchPickup = pickupsRes.body.data.find((p: any) => p.wasteBatchId === batchId);
    expect(matchPickup).toBeDefined();
    expect(matchPickup.city).toBe('Nandyal');
    pickupRequestId = matchPickup.id;

    // Verify public tracking endpoint returns Nandyal batch without PII
    const publicRes = await request(app).get(`/api/v1/waste/public/${batchNumber}`);
    expect(publicRes.status).toBe(200);
    expect(publicRes.body.data.batchNumber).toBe(batchNumber);
    expect(publicRes.body.data.contributor).toBeUndefined();
  }, 60000);

  it('3. Scans QR URL, verifies 9 kg collected (180 pts immediate), completes recycling, and verifies authenticated report exports', async () => {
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

    // Scan using full public QR tracking URL
    const scanRes = await request(app)
      .post('/api/v1/waste/scan-qr')
      .set('Authorization', `Bearer ${collectorToken}`)
      .send({ qrToken: qrTrackingUrl });
    expect(scanRes.status).toBe(200);
    expect(scanRes.body.data.batchNumber).toBe(batchNumber);

    // Confirm 9 kg PET collected -> immediately credits 9 * 20 = 180 pts
    const collectRes = await request(app)
      .post(`/api/v1/collectors/collect/${batchId}`)
      .set('Authorization', `Bearer ${collectorToken}`)
      .send({ verifiedCategory: 'PET', measuredWeightKg: 9 });
    expect(collectRes.status).toBe(201);
    expect(collectRes.body.data.rewardResult.pointsCredited).toBe(180);

    // Repeat collection must fail with 409 and NOT duplicate rewards
    const dupCollect = await request(app)
      .post(`/api/v1/collectors/collect/${batchId}`)
      .set('Authorization', `Bearer ${collectorToken}`)
      .send({ verifiedCategory: 'PET', measuredWeightKg: 9 });
    expect(dupCollect.status).toBe(409);

    const walletAfterCollect = await request(app)
      .get('/api/v1/rewards/wallet')
      .set('Authorization', `Bearer ${contributorToken}`);
    expect(Number(walletAfterCollect.body.data.balancePoints)).toBe(180);

    // Dispatch & recycle 8 kg recycled, 0.5 kg rejected, 0.5 kg loss
    const dispatchRes = await request(app)
      .post(`/api/v1/collectors/dispatch/${batchId}`)
      .set('Authorization', `Bearer ${collectorToken}`)
      .send({ recyclingCenterId: centerId });
    expect(dispatchRes.status).toBe(200);

    const receiveRes = await request(app)
      .post(`/api/v1/recycling/receive/${batchId}`)
      .set('Authorization', `Bearer ${recyclerToken}`)
      .send({ receivedWeightKg: 9, confirmedCategory: 'PET', accept: true });
    expect(receiveRes.status).toBe(200);

    const verifyRes = await request(app)
      .post(`/api/v1/recycling/verify/${batchId}`)
      .set('Authorization', `Bearer ${recyclerToken}`)
      .send({
        confirmedCategory: 'PET',
        recycledWeightKg: 8,
        rejectedWeightKg: 0.5,
        processingLossKg: 0.5,
      });
    expect(verifyRes.status).toBe(201);
    expect(verifyRes.body.data.massBalance.remainingInventoryKg).toBe(0);
    certificateNumber = verifyRes.body.data.certificate.certificateNumber;

    // Wallet still has exactly 180 pts (no duplicate reward on recycling completion)
    const walletAfterRecycle = await request(app)
      .get('/api/v1/rewards/wallet')
      .set('Authorization', `Bearer ${contributorToken}`);
    expect(Number(walletAfterRecycle.body.data.balancePoints)).toBe(180);

    // Verify authenticated CSV & PDF report exports for Admin, and 403 for Contributor
    const adminCsv = await request(app)
      .get('/api/v1/reports/export/csv?type=batches')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminCsv.status).toBe(200);
    expect(adminCsv.headers['content-type']).toContain('text/csv');

    const adminPdf = await request(app)
      .get('/api/v1/reports/export/pdf')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminPdf.status).toBe(200);
    expect(adminPdf.headers['content-type']).toContain('application/pdf');

    const unauthCsv = await request(app).get('/api/v1/reports/export/csv?type=batches');
    expect(unauthCsv.status).toBe(401);

    const contribCsv = await request(app)
      .get('/api/v1/reports/export/csv?type=batches')
      .set('Authorization', `Bearer ${contributorToken}`);
    expect(contribCsv.status).toBe(403);

    // Verify certificate
    const certRes = await request(app).get(`/api/v1/reports/certificates/verify/${certificateNumber}`);
    expect(certRes.status).toBe(200);
  }, 90000);
});
