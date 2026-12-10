import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { FacilityCategory, FacilityVerificationStatus, RecoveryClassification } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { facilityDiscoveryLimiter } from '../../middleware/rateLimiter';
import { sendSuccess } from '../../utils/response';
import { NotFoundError } from '../../utils/errors';
import { haversineDistanceKm } from '../collectors/collectors.service';
import {
  discoverOverpassFacilities,
  geocodeAddressNominatim,
  importInitialRealFacilities,
  reverseGeocodeNominatim,
} from './discovery.service';
import { recordAuditLog } from '../../services/audit.service';

const router = Router();

// Public/Authenticated Dynamic Facility Search (EcoMap)
router.get('/', facilityDiscoveryLimiter, async (req: Request, res: Response) => {
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const district = typeof req.query.district === 'string' ? req.query.district.trim() : '';
  const state = typeof req.query.state === 'string' ? req.query.state.trim() : '';
  const postalCode = typeof req.query.postalCode === 'string' ? req.query.postalCode.trim() : '';
  const category = typeof req.query.category === 'string' ? (req.query.category as FacilityCategory) : undefined;
  const plastic = typeof req.query.plastic === 'string' ? req.query.plastic.trim().toUpperCase() : '';
  const verifiedOnly = req.query.verifiedOnly === 'true';
  const partnersOnly = req.query.partnersOnly === 'true';
  const radiusKm = Number(req.query.radiusKm) || 50;

  let searchLat = req.query.lat ? Number(req.query.lat) : null;
  let searchLng = req.query.lng ? Number(req.query.lng) : null;

  // Geocode city/postalCode if lat/lng not provided
  if ((searchLat === null || searchLng === null) && (city || postalCode || district)) {
    const queryStr = [city, district, state, postalCode, 'India'].filter(Boolean).join(', ');
    const geo = await geocodeAddressNominatim(queryStr);
    if (geo) {
      searchLat = geo.latitude;
      searchLng = geo.longitude;
    }
  }

  // Optional Overpass discovery when user explicitly explores a region
  if (req.query.discover === 'true' && searchLat !== null && searchLng !== null) {
    await discoverOverpassFacilities(searchLat, searchLng, Math.min(radiusKm, 50));
  }

  const facilities = await prisma.facility.findMany({
    where: {
      deletedAt: null,
      ...(category ? { category } : {}),
      ...(verifiedOnly ? { verificationStatus: { in: ['VERIFIED_EXTERNAL', 'VERIFIED_PARTNER'] } } : {}),
      ...(partnersOnly ? { isActivePartner: true } : {}),
      ...(plastic ? { materials: { some: { plasticCode: plastic } } } : {}),
      ...(searchLat === null && city
        ? {
            OR: [
              { city: { contains: city, mode: 'insensitive' } },
              { district: { contains: city, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(searchLat === null && district ? { district: { contains: district, mode: 'insensitive' } } : {}),
      ...(postalCode && searchLat === null ? { postalCode: { contains: postalCode } } : {}),
    },
    include: {
      materials: true,
      capacity: true,
      sources: { select: { sourceName: true, sourceUrl: true, discoveredAt: true } },
    },
    orderBy: { name: 'asc' },
    take: 250,
  });

  const enriched = facilities
    .map((f) => {
      let distanceKm: number | null = null;
      if (searchLat !== null && searchLng !== null && f.latitude && f.longitude) {
        distanceKm = haversineDistanceKm(
          searchLat,
          searchLng,
          Number(f.latitude),
          Number(f.longitude)
        );
      }
      return { ...f, distanceKm };
    })
    .filter((f) => {
      if (searchLat !== null && searchLng !== null && f.distanceKm !== null) {
        return f.distanceKm <= radiusKm;
      }
      return true;
    })
    .sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));

  return sendSuccess(res, {
    facilities: enriched,
    searchCenter: searchLat !== null && searchLng !== null ? { lat: searchLat, lng: searchLng } : null,
  });
});

// Geocode helper endpoint (Nominatim proxy with server caching)
router.get('/geocode', async (req: Request, res: Response) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) return sendSuccess(res, null);
  const geo = await geocodeAddressNominatim(q);
  return sendSuccess(res, geo);
});

// Reverse geocode helper endpoint (Nominatim proxy with server caching)
router.get('/reverse-geocode', async (req: Request, res: Response) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (Number.isNaN(lat) || Number.isNaN(lng)) {
    return sendSuccess(res, null, 'Invalid coordinates');
  }
  const result = await reverseGeocodeNominatim(lat, lng);
  return sendSuccess(res, result);
});

// Admin: Import the 12 initial Nandyal & Kurnool facilities
router.post(
  '/import-initial',
  authenticate,
  requireRole('ADMIN'),
  async (req: Request, res: Response) => {
    const result = await importInitialRealFacilities();
    await recordAuditLog({
      userId: req.user!.userId,
      action: 'FACILITIES_INITIAL_IMPORT',
      entityType: 'Facility',
      details: result,
    });
    return sendSuccess(res, result, 'Initial real-world facility import completed', 201);
  }
);

// Admin: Import verified directory rows
router.post(
  '/import-batch',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      records: z.array(
        z.object({
          name: z.string().min(2),
          category: z.nativeEnum(FacilityCategory),
          recoveryClassification: z.nativeEnum(RecoveryClassification).default('MATERIAL_RECYCLING'),
          address: z.string().min(2),
          city: z.string().min(2),
          district: z.string().optional(),
          state: z.string().min(2),
          postalCode: z.string().optional(),
          sourceName: z.string().default('ADMIN_CSV_IMPORT'),
          sourceUrl: z.string().optional(),
        })
      ),
    }),
  }),
  async (req: Request, res: Response) => {
    let imported = 0;
    for (const rec of req.body.records) {
      const geo = await geocodeAddressNominatim(`${rec.address}, ${rec.city}, ${rec.state}, India`);
      await prisma.facility.create({
        data: {
          name: rec.name,
          category: rec.category,
          recoveryClassification: rec.recoveryClassification,
          address: rec.address,
          city: rec.city,
          district: rec.district,
          state: rec.state,
          postalCode: rec.postalCode,
          latitude: geo?.latitude ?? null,
          longitude: geo?.longitude ?? null,
          verificationStatus: 'PENDING_VERIFICATION',
          isActivePartner: false,
          sources: {
            create: {
              sourceName: rec.sourceName,
              externalId: `${rec.sourceName}:${rec.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}:${Date.now()}`,
              sourceUrl: rec.sourceUrl,
            },
          },
        },
      });
      imported += 1;
    }
    return sendSuccess(res, { imported }, 'Directory records imported for verification', 201);
  }
);

// Admin: Verify or onboard a facility
router.patch(
  '/:id/verify',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      verificationStatus: z.nativeEnum(FacilityVerificationStatus),
      isActivePartner: z.boolean().optional(),
      notes: z.string().optional(),
      supportedPlastics: z.array(z.string()).optional(),
      dailyCapacityKg: z.coerce.number().positive().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const facility = await prisma.facility.findUnique({ where: { id: String(req.params.id) } });
    if (!facility) throw new NotFoundError('Facility not found');

    const updated = await prisma.$transaction(async (tx) => {
      const f = await tx.facility.update({
        where: { id: facility.id },
        data: {
          verificationStatus: req.body.verificationStatus,
          isActivePartner:
            req.body.isActivePartner ?? req.body.verificationStatus === 'VERIFIED_PARTNER',
          lastVerifiedAt: new Date(),
          verifiedById: req.user!.userId,
        },
      });

      await tx.facilityVerification.create({
        data: {
          facilityId: facility.id,
          status: req.body.verificationStatus,
          verifiedById: req.user!.userId,
          notes: req.body.notes,
        },
      });

      if (req.body.supportedPlastics?.length) {
        for (const code of req.body.supportedPlastics) {
          await tx.facilityMaterial.upsert({
            where: { facilityId_plasticCode: { facilityId: facility.id, plasticCode: code } },
            update: {},
            create: { facilityId: facility.id, plasticCode: code },
          });
        }
      }

      if (req.body.dailyCapacityKg) {
        await tx.facilityCapacity.upsert({
          where: { facilityId: facility.id },
          update: { dailyCapacityKg: req.body.dailyCapacityKg },
          create: { facilityId: facility.id, dailyCapacityKg: req.body.dailyCapacityKg },
        });
      }

      return f;
    });

    await recordAuditLog({
      userId: req.user!.userId,
      action: 'FACILITY_VERIFIED',
      entityType: 'Facility',
      entityId: facility.id,
      details: req.body,
    });

    return sendSuccess(res, updated, 'Facility verification updated');
  }
);

export default router;
