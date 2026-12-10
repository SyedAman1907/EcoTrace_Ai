import { Router, Request, Response } from 'express';
import { z } from 'zod';
import PDFDocument from 'pdfkit';
import { authenticate, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { reportExportLimiter } from '../../middleware/rateLimiter';
import { prisma } from '../../config/prisma';
import { sendSuccess } from '../../utils/response';
import { NotFoundError } from '../../utils/errors';
import { generateCertificateQR } from '../waste/qr.service';

const router = Router();

// Public Certificate Verification (no unnecessary PII)
router.get('/certificates/verify/:certificateNumber', async (req: Request, res: Response) => {
  const cert = await prisma.certificate.findUnique({
    where: { certificateNumber: String(req.params.certificateNumber) },
    select: {
      certificateNumber: true,
      plasticCategory: true,
      recycledWeightKg: true,
      issuedAt: true,
      contributor: { select: { fullName: true } },
      recyclingCenter: { select: { centerName: true, city: true, state: true } },
      wasteBatch: { select: { batchNumber: true, status: true } },
    },
  });
  if (!cert) throw new NotFoundError('Certificate not found');
  return sendSuccess(res, cert, 'Certificate verified');
});

// List user's certificates
router.get('/certificates', authenticate, async (req: Request, res: Response) => {
  const where =
    req.user!.role === 'CONTRIBUTOR' ? { contributorId: req.user!.userId } : undefined;
  const certs = await prisma.certificate.findMany({
    where,
    orderBy: { issuedAt: 'desc' },
    include: {
      recyclingCenter: { select: { centerName: true, city: true } },
      wasteBatch: { select: { batchNumber: true } },
    },
  });
  return sendSuccess(res, certs);
});

// Download PDF Recycling Certificate
router.get('/certificates/:certificateNumber/pdf', async (req: Request, res: Response) => {
  const cert = await prisma.certificate.findUnique({
    where: { certificateNumber: String(req.params.certificateNumber) },
    include: {
      contributor: { select: { fullName: true } },
      recyclingCenter: { select: { centerName: true, city: true, state: true } },
      wasteBatch: { select: { batchNumber: true } },
    },
  });
  if (!cert) throw new NotFoundError('Certificate not found');

  const qrDataUrl = await generateCertificateQR(cert.certificateNumber, cert.verificationToken);
  const qrBuffer = Buffer.from(qrDataUrl.split(',')[1], 'base64');

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="${cert.certificateNumber}.pdf"`
  );

  const doc = new PDFDocument({ size: 'A4', margin: 50 });
  doc.pipe(res);

  doc
    .rect(25, 25, doc.page.width - 50, doc.page.height - 50)
    .lineWidth(2)
    .stroke('#172D23');

  doc.fontSize(24).fillColor('#172D23').text('ECOTRACE AI', { align: 'center' });
  doc
    .fontSize(12)
    .fillColor('#22C55E')
    .text('VERIFIED PLASTIC RECYCLING CERTIFICATE', { align: 'center' });
  doc.moveDown(2);

  doc.fontSize(14).fillColor('#172D23').text('This certifies that', { align: 'center' });
  doc.moveDown(0.5);
  doc.fontSize(22).fillColor('#172D23').text(cert.contributor.fullName, { align: 'center' });
  doc.moveDown(1);

  doc
    .fontSize(12)
    .fillColor('#333333')
    .text(
      `has responsibly contributed ${Number(cert.recycledWeightKg).toFixed(3)} kg of ${cert.plasticCategory} plastic waste (Batch ${cert.wasteBatch.batchNumber}), which was verified and processed through mass-balance reconciliation.`,
      { align: 'center', lineGap: 4 }
    );

  doc.moveDown(2);
  doc.fontSize(11).fillColor('#172D23');
  doc.text(`Certificate ID: ${cert.certificateNumber}`);
  doc.text(`Recycling Center: ${cert.recyclingCenter.centerName} (${cert.recyclingCenter.city}, ${cert.recyclingCenter.state})`);
  doc.text(`Verified Recycled Quantity: ${Number(cert.recycledWeightKg).toFixed(3)} kg`);
  doc.text(`Plastic Category: ${cert.plasticCategory}`);
  doc.text(`Issued Date: ${cert.issuedAt.toISOString().split('T')[0]}`);

  doc.moveDown(2);
  doc.image(qrBuffer, doc.page.width / 2 - 60, doc.y, { width: 120 });
  doc.moveDown(8);
  doc
    .fontSize(9)
    .fillColor('#666666')
    .text('Scan QR code to verify authenticity on EcoTrace AI.', { align: 'center' });

  doc.end();
});

// Download CSV Report (Waste Batches / Recycling Performance / Audit Logs)
router.get(
  '/export/csv',
  authenticate,
  requireRole('ADMIN', 'RECYCLING_CENTER'),
  reportExportLimiter,
  async (req: Request, res: Response) => {
    const type = typeof req.query.type === 'string' ? req.query.type : 'batches';

    let csv = '';
    if (type === 'audit') {
      const logs = await prisma.auditLog.findMany({
        take: 500,
        orderBy: { createdAt: 'desc' },
        include: { user: { select: { email: true } } },
      });
      csv = 'Timestamp,User,Action,EntityType,EntityId\n';
      csv += logs
        .map(
          (l) =>
            `"${l.createdAt.toISOString()}","${l.user?.email || 'system'}","${l.action}","${l.entityType}","${l.entityId || ''}"`
        )
        .join('\n');
    } else if (type === 'rewards') {
      const txs = await prisma.rewardTransaction.findMany({
        take: 1000,
        orderBy: { createdAt: 'desc' },
        include: {
          wallet: { include: { user: { select: { email: true, fullName: true } } } },
          wasteBatch: { select: { batchNumber: true } },
        },
      });
      csv = 'Timestamp,User,Email,BatchNumber,Type,Points,Description\n';
      csv += txs
        .map(
          (t) =>
            `"${t.createdAt.toISOString()}","${t.wallet.user.fullName}","${t.wallet.user.email}","${t.wasteBatch?.batchNumber || ''}","${t.type}",${t.points},"${t.description.replace(/"/g, '""')}"`
        )
        .join('\n');
    } else if (type === 'environmental') {
      const impacts = await prisma.environmentalImpact.findMany({
        take: 1000,
        orderBy: { calculatedAt: 'desc' },
        include: { wasteBatch: { select: { batchNumber: true } } },
      });
      csv = 'CalculatedAt,BatchNumber,RecycledKg,CO2eAvoidedKg,EnergySavedKwh,VirginDisplacedKg,LandfillDivertedKg\n';
      csv += impacts
        .map(
          (i) =>
            `"${i.calculatedAt.toISOString()}","${i.wasteBatch.batchNumber}",${i.recycledWeightKg},${i.co2eAvoidedKg},${i.energySavedKwh},${i.virginPlasticDisplacedKg},${i.landfillDivertedKg}`
        )
        .join('\n');
    } else {
      const batches = await prisma.wasteBatch.findMany({
        where: { deletedAt: null },
        take: 1000,
        orderBy: { createdAt: 'desc' },
        include: { plasticType: { select: { code: true } } },
      });
      csv =
        'BatchNumber,Status,Category,PickupCity,EstimatedKg,CollectedKg,ReceivedKg,RecycledKg,RejectedKg,LossKg,CreatedAt\n';
      csv += batches
        .map(
          (b) =>
            `"${b.batchNumber}","${b.status}","${b.plasticType?.code || 'OTHER'}","${b.pickupCity || ''}",${b.estimatedWeightKg},${b.collectedWeightKg || 0},${b.receivedWeightKg || 0},${b.recycledWeightKg || 0},${b.rejectedWeightKg || 0},${b.processingLossKg || 0},"${b.createdAt.toISOString()}"`
        )
        .join('\n');
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="ecotrace-${type}-report.csv"`);
    return res.send(csv);
  }
);

// Download PDF Sustainability & Operations Summary Report (authenticated)
router.get(
  '/export/pdf',
  authenticate,
  requireRole('ADMIN', 'RECYCLING_CENTER'),
  reportExportLimiter,
  async (_req: Request, res: Response) => {
    const [batchAgg, impactAgg, totalBatches] = await Promise.all([
      prisma.wasteBatch.aggregate({
        where: { deletedAt: null },
        _sum: { estimatedWeightKg: true, collectedWeightKg: true, recycledWeightKg: true },
      }),
      prisma.environmentalImpact.aggregate({
        _sum: { co2eAvoidedKg: true, energySavedKwh: true, landfillDivertedKg: true },
      }),
      prisma.wasteBatch.count({ where: { deletedAt: null } }),
    ]);

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="ecotrace-summary-report.pdf"');

    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    doc.pipe(res);

    doc.fontSize(22).fillColor('#172D23').text('EcoTrace AI — Operations & Sustainability Report');
    doc.fontSize(10).fillColor('#666666').text(`Generated: ${new Date().toISOString()}`);
    doc.moveDown(1.5);

    doc.fontSize(13).fillColor('#172D23').text('Platform Totals (Verified PostgreSQL Records)');
    doc.moveDown(0.5);
    doc.fontSize(11);
    doc.text(`Total Registered Batches: ${totalBatches}`);
    doc.text(`Total Estimated Weight: ${Number(batchAgg._sum.estimatedWeightKg || 0).toFixed(2)} kg`);
    doc.text(`Total Verified Collected Weight: ${Number(batchAgg._sum.collectedWeightKg || 0).toFixed(2)} kg`);
    doc.text(`Total Verified Recycled Weight: ${Number(batchAgg._sum.recycledWeightKg || 0).toFixed(2)} kg`);
    doc.moveDown(1);

    doc.fontSize(13).text('Estimated Environmental Impact');
    doc.moveDown(0.5);
    doc.fontSize(11);
    doc.text(`Estimated CO2e Avoided: ${Number(impactAgg._sum.co2eAvoidedKg || 0).toFixed(2)} kg`);
    doc.text(`Estimated Energy Saved: ${Number(impactAgg._sum.energySavedKwh || 0).toFixed(2)} kWh`);
    doc.text(`Estimated Landfill Diverted: ${Number(impactAgg._sum.landfillDivertedKg || 0).toFixed(2)} kg`);

    doc.end();
  }
);

// Complaints & Support
router.get('/complaints', authenticate, async (req: Request, res: Response) => {
  const where = req.user!.role === 'ADMIN' ? undefined : { userId: req.user!.userId };
  const complaints = await prisma.complaint.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: { user: { select: { fullName: true, email: true } } },
  });
  return sendSuccess(res, complaints);
});

router.post(
  '/complaints',
  authenticate,
  validate({
    body: z.object({
      subject: z.string().min(3).max(160),
      category: z.string().min(2).max(60),
      description: z.string().min(10).max(2000),
    }),
  }),
  async (req: Request, res: Response) => {
    const complaint = await prisma.complaint.create({
      data: {
        userId: req.user!.userId,
        ...req.body,
      },
    });
    return sendSuccess(res, complaint, 'Support ticket submitted', 201);
  }
);

router.patch(
  '/complaints/:id',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      status: z.enum(['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED']),
      resolution: z.string().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const updated = await prisma.complaint.update({
      where: { id: String(req.params.id) },
      data: {
        status: req.body.status,
        resolution: req.body.resolution,
        assignedToId: req.user!.userId,
      },
    });
    return sendSuccess(res, updated, 'Complaint updated');
  }
);

// Admin Audit Logs
router.get(
  '/audit-logs',
  authenticate,
  requireRole('ADMIN'),
  async (_req: Request, res: Response) => {
    const logs = await prisma.auditLog.findMany({
      take: 100,
      orderBy: { createdAt: 'desc' },
      include: { user: { select: { fullName: true, email: true, role: true } } },
    });
    return sendSuccess(res, logs);
  }
);

export default router;
