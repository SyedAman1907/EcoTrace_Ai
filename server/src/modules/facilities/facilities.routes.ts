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

// Intelligent Recycling Facility Matching
router.get('/recommend', async (req: Request, res: Response) => {
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const plastic = typeof req.query.plastic === 'string' ? req.query.plastic.trim().toUpperCase() : '';
  let lat = req.query.lat ? Number(req.query.lat) : null;
  let lng = req.query.lng ? Number(req.query.lng) : null;

  if ((lat === null || lng === null) && city) {
    const geo = await geocodeAddressNominatim(`${city}, India`);
    if (geo) {
      lat = geo.latitude;
      lng = geo.longitude;
    }
  }

  const facilities = await prisma.facility.findMany({
    where: {
      deletedAt: null,
      recoveryClassification: 'MATERIAL_RECYCLING',
      verificationStatus: { notIn: ['REJECTED', 'CLOSED'] },
    },
    include: { materials: true, capacity: true },
    take: 100,
  });

  const ranked = facilities
    .map((f) => {
      let distanceKm: number | null = null;
      let score = f.isActivePartner ? 40 : 10;
      if (f.verificationStatus === 'VERIFIED_EXTERNAL') score += 15;
      if (plastic && f.materials.some((m) => m.plasticCode === plastic)) score += 25;
      if (city && (f.city.toLowerCase().includes(city.toLowerCase()) || (f.district || '').toLowerCase().includes(city.toLowerCase()))) {
        score += 20;
      }
      if (lat !== null && lng !== null && f.latitude && f.longitude) {
        distanceKm = haversineDistanceKm(lat, lng, Number(f.latitude), Number(f.longitude));
        score += Math.max(0, 40 - distanceKm * 0.5);
      }
      return {
        ...f,
        distanceKm,
        matchScore: Number(score.toFixed(1)),
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore)
    .slice(0, 5);

  return sendSuccess(res, ranked);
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

// Admin: Data Source Management overview
router.get('/sources', authenticate, requireRole('ADMIN'), async (_req: Request, res: Response) => {
  const [grouped, totalFacilities, verifiedPartners] = await Promise.all([
    prisma.facilitySource.groupBy({
      by: ['sourceName', 'sourceUrl'],
      _count: { id: true },
      _max: { discoveredAt: true },
    }),
    prisma.facility.count({ where: { deletedAt: null } }),
    prisma.facility.count({ where: { deletedAt: null, isActivePartner: true } }),
  ]);

  const sources = [
    {
      sourceName: 'OpenStreetMap Overpass API',
      sourceUrl: 'https://overpass-api.de/api/interpreter',
      apiAvailable: true,
      verificationStatus: 'EXTERNAL_UNVERIFIED',
      importedCount:
        grouped.find((g) => g.sourceName.toLowerCase().includes('overpass'))?._count.id ?? 0,
      lastSyncAt:
        grouped.find((g) => g.sourceName.toLowerCase().includes('overpass'))?._max.discoveredAt ?? null,
    },
    {
      sourceName: 'Nominatim Geocoding',
      sourceUrl: 'https://nominatim.openstreetmap.org',
      apiAvailable: true,
      verificationStatus: 'GEOCODER_ONLY',
      importedCount: 0,
      lastSyncAt: null,
    },
    {
      sourceName: 'CPCB / APPCB Official Directory (CSV Import)',
      sourceUrl: 'https://cpcb.nic.in',
      apiAvailable: false,
      verificationStatus: 'ADMIN_REVIEW_REQUIRED',
      importedCount:
        grouped
          .filter((g) => g.sourceName.toLowerCase().includes('cpcb') || g.sourceName.toLowerCase().includes('csv'))
          .reduce((acc, g) => acc + g._count.id, 0),
      lastSyncAt:
        grouped.find((g) => g.sourceName.toLowerCase().includes('cpcb') || g.sourceName.toLowerCase().includes('csv'))
          ?._max.discoveredAt ?? null,
    },
  ];

  return sendSuccess(res, {
    sources,
    persistedSources: grouped,
    totals: { totalFacilities, verifiedPartners },
  });
});

// Admin: CSV / Structured Directory Import for CPCB & SPCB plastic/e-waste recyclers
router.post(
  '/import-csv',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      sourceName: z.string().min(2).default('CPCB_CSV_DIRECTORY'),
      sourceUrl: z.string().url().optional(),
      rows: z
        .array(
          z.object({
            name: z.string().min(2),
            category: z.nativeEnum(FacilityCategory).default('PLASTIC_RECYCLING_FACTORY'),
            address: z.string().min(2),
            city: z.string().optional(),
            district: z.string().optional(),
            state: z.string().optional(),
            postalCode: z.string().optional(),
            latitude: z.coerce.number().optional(),
            longitude: z.coerce.number().optional(),
            permitNumber: z.string().optional(),
            supportedMaterials: z.array(z.string()).optional(),
          })
        )
        .min(1)
        .max(200),
    }),
  }),
  async (req: Request, res: Response) => {
    let importedCount = 0;
    let duplicateCount = 0;
    let failedCount = 0;

    for (const row of req.body.rows) {
      try {
        const existing = await prisma.facility.findFirst({
          where: {
            deletedAt: null,
            name: { equals: row.name, mode: 'insensitive' },
            ...(row.city ? { city: { equals: row.city, mode: 'insensitive' } } : {}),
          },
        });
        if (existing) {
          duplicateCount += 1;
          continue;
        }

        let lat = row.latitude;
        let lng = row.longitude;
        if ((lat === undefined || lng === undefined) && (row.address || row.city)) {
          const geo = await geocodeAddressNominatim(
            [row.address, row.city, row.district, row.state, row.postalCode, 'India']
              .filter(Boolean)
              .join(', ')
          ).catch(() => null);
          if (geo) {
            lat = geo.latitude;
            lng = geo.longitude;
          }
        }

        const created = await prisma.facility.create({
          data: {
            name: row.name,
            category: row.category,
            address: row.address,
            city: row.city || 'Unknown',
            district: row.district,
            state: row.state || 'India',
            postalCode: row.postalCode,
            latitude: lat,
            longitude: lng,
            regulatoryRegNumber: row.permitNumber,
            verificationStatus: 'PENDING_VERIFICATION',
            isActivePartner: false,
            sources: {
              create: {
                sourceName: req.body.sourceName,
                sourceUrl: req.body.sourceUrl,
                externalId: `${req.body.sourceName}:${row.name}:${row.postalCode || row.city || ''}`,
              },
            },
          },
        });

        if (row.supportedMaterials?.length) {
          for (const code of row.supportedMaterials) {
            await prisma.facilityMaterial.create({
              data: { facilityId: created.id, plasticCode: code.toUpperCase() },
            });
          }
        }
        importedCount += 1;
      } catch {
        failedCount += 1;
      }
    }

    await recordAuditLog({
      userId: req.user!.userId,
      action: 'FACILITY_CSV_IMPORT',
      entityType: 'Facility',
      entityId: req.body.sourceName,
      details: { importedCount, duplicateCount, failedCount },
    });

    return sendSuccess(
      res,
      { importedCount, duplicateCount, failedCount },
      'Directory import completed',
      201
    );
  }
);

export default router;
