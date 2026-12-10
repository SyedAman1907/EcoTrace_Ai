import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { Prisma, VehicleCategory } from '@prisma/client';
import { prisma } from '../../config/prisma';
import { authenticate, requireRole } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { gpsUpdateLimiter } from '../../middleware/rateLimiter';
import { sendSuccess } from '../../utils/response';
import { BadRequestError, ConflictError, NotFoundError } from '../../utils/errors';
import { haversineDistanceKm } from '../collectors/collectors.service';
import { getIO } from '../../sockets/socket';
import { recordAuditLog } from '../../services/audit.service';

const router = Router();

// Authorized live vehicle markers (Contributors see ONLY vehicles assigned to their active pickups; Admins & Collectors see fleet)
router.get('/vehicles/live', authenticate, async (req: Request, res: Response) => {
  if (req.user!.role === 'CONTRIBUTOR') {
    const activeBatches = await prisma.wasteBatch.findMany({
      where: {
        contributorId: req.user!.userId,
        status: { in: ['COLLECTOR_ASSIGNED', 'PICKUP_SCHEDULED', 'COLLECTED', 'IN_TRANSIT'] },
      },
      select: { pickupRequest: { select: { id: true } } },
    });
    const pickupIds = activeBatches.map((b) => b.pickupRequest?.id).filter(Boolean) as string[];
    if (pickupIds.length === 0) return sendSuccess(res, []);

    const assignments = await prisma.vehicleAssignment.findMany({
      where: { pickupRequestId: { in: pickupIds }, status: 'ACTIVE' },
      include: {
        vehicle: {
          select: {
            id: true,
            registrationNumber: true,
            vehicleType: true,
            gpsTrackingActive: true,
            lastKnownLat: true,
            lastKnownLng: true,
            lastLocationAt: true,
          },
        },
      },
    });
    return sendSuccess(
      res,
      assignments.map((a) => a.vehicle).filter((v) => v.lastKnownLat && v.lastKnownLng)
    );
  }

  const vehicles = await prisma.collectionVehicle.findMany({
    where: { deletedAt: null, isVerified: true },
    select: {
      id: true,
      registrationNumber: true,
      vehicleType: true,
      serviceArea: true,
      maxLoadKg: true,
      currentLoadKg: true,
      isAvailable: true,
      gpsTrackingActive: true,
      lastKnownLat: true,
      lastKnownLng: true,
      lastLocationAt: true,
    },
  });
  return sendSuccess(res, vehicles);
});

// Admin / Collector: List all vehicles
router.get(
  '/vehicles',
  authenticate,
  requireRole('ADMIN', 'COLLECTOR'),
  async (_req: Request, res: Response) => {
    const vehicles = await prisma.collectionVehicle.findMany({
      where: { deletedAt: null },
      include: {
        drivers: true,
        maintenances: { orderBy: { scheduledDate: 'desc' }, take: 3 },
        assignments: { where: { status: 'ACTIVE' } },
      },
      orderBy: { createdAt: 'desc' },
    });
    return sendSuccess(res, vehicles);
  }
);

// Admin: Register collection vehicle
router.post(
  '/vehicles',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      registrationNumber: z.string().min(4).max(30).trim().toUpperCase(),
      vehicleType: z.nativeEnum(VehicleCategory),
      makeModel: z.string().optional(),
      maxLoadKg: z.coerce.number().positive(),
      supportedPlastics: z.array(z.string()).default(['PET', 'HDPE', 'PP']),
      serviceArea: z.string().min(2),
      driverName: z.string().optional(),
      driverLicense: z.string().optional(),
      driverPhone: z.string().optional(),
      collectorId: z.string().uuid().optional(),
      isVerified: z.boolean().default(true),
    }),
  }),
  async (req: Request, res: Response) => {
    const vehicle = await prisma.collectionVehicle.create({
      data: {
        registrationNumber: req.body.registrationNumber,
        vehicleType: req.body.vehicleType,
        makeModel: req.body.makeModel,
        maxLoadKg: new Prisma.Decimal(req.body.maxLoadKg),
        supportedPlastics: req.body.supportedPlastics,
        serviceArea: req.body.serviceArea,
        isVerified: req.body.isVerified,
        ...(req.body.driverName && req.body.driverLicense
          ? {
              drivers: {
                create: {
                  fullName: req.body.driverName,
                  licenseNumber: req.body.driverLicense,
                  phone: req.body.driverPhone,
                  collectorId: req.body.collectorId,
                },
              },
            }
          : {}),
      },
      include: { drivers: true },
    });

    await recordAuditLog({
      userId: req.user!.userId,
      action: 'VEHICLE_REGISTERED',
      entityType: 'CollectionVehicle',
      entityId: vehicle.id,
    });

    return sendSuccess(res, vehicle, 'Collection vehicle registered', 201);
  }
);

// Admin: Schedule vehicle maintenance
router.post(
  '/vehicles/:id/maintenance',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      scheduledDate: z.string(),
      description: z.string().min(3),
    }),
  }),
  async (req: Request, res: Response) => {
    const maint = await prisma.vehicleMaintenance.create({
      data: {
        vehicleId: String(req.params.id),
        scheduledDate: new Date(req.body.scheduledDate),
        description: req.body.description,
      },
    });
    return sendSuccess(res, maint, 'Maintenance scheduled', 201);
  }
);

// Smart Vehicle Recommendation for a Pickup Request
router.get(
  '/recommend/:pickupRequestId',
  authenticate,
  requireRole('ADMIN'),
  async (req: Request, res: Response) => {
    const pickup = await prisma.pickupRequest.findUnique({
      where: { id: String(req.params.pickupRequestId) },
      include: { wasteBatch: { include: { plasticType: true } } },
    });
    if (!pickup) throw new NotFoundError('Pickup request not found');

    const batchWeight = Number(pickup.wasteBatch.estimatedWeightKg);
    const plasticCode = pickup.wasteBatch.plasticType?.code;

    const vehicles = await prisma.collectionVehicle.findMany({
      where: { deletedAt: null, isAvailable: true, isVerified: true },
      include: { drivers: true },
    });

    const scored = vehicles
      .filter((v) => Number(v.maxLoadKg) - Number(v.currentLoadKg) >= batchWeight)
      .map((v) => {
        let distanceKm: number | null = null;
        let distScore = 40;
        if (pickup.latitude && pickup.longitude && v.lastKnownLat && v.lastKnownLng) {
          distanceKm = haversineDistanceKm(
            Number(pickup.latitude),
            Number(pickup.longitude),
            Number(v.lastKnownLat),
            Number(v.lastKnownLng)
          );
          distScore = Math.max(0, 100 - distanceKm * 2.5);
        }
        const areaBonus =
          pickup.city && v.serviceArea.toLowerCase().includes(pickup.city.toLowerCase()) ? 25 : 0;
        const plasticBonus =
          plasticCode && v.supportedPlastics.includes(plasticCode) ? 15 : 0;

        return {
          vehicleId: v.id,
          registrationNumber: v.registrationNumber,
          vehicleType: v.vehicleType,
          serviceArea: v.serviceArea,
          remainingCapacityKg: Number((Number(v.maxLoadKg) - Number(v.currentLoadKg)).toFixed(2)),
          estimatedDistanceKm: distanceKm,
          score: Number((distScore * 0.5 + areaBonus + plasticBonus).toFixed(2)),
        };
      })
      .sort((a, b) => b.score - a.score);

    return sendSuccess(res, scored);
  }
);

// Admin: Assign vehicle to pickup request
router.post(
  '/assign',
  authenticate,
  requireRole('ADMIN'),
  validate({
    body: z.object({
      vehicleId: z.string().uuid(),
      pickupRequestId: z.string().uuid(),
      collectorId: z.string().uuid().optional(),
    }),
  }),
  async (req: Request, res: Response) => {
    const { vehicleId, pickupRequestId, collectorId } = req.body;
    const [vehicle, pickup, existing] = await Promise.all([
      prisma.collectionVehicle.findUnique({ where: { id: vehicleId } }),
      prisma.pickupRequest.findUnique({
        where: { id: pickupRequestId },
        include: { wasteBatch: true },
      }),
      prisma.vehicleAssignment.findFirst({
        where: { pickupRequestId, status: 'ACTIVE' },
      }),
    ]);

    if (!vehicle || !vehicle.isVerified) throw new BadRequestError('Verified vehicle required');
    if (!pickup) throw new NotFoundError('Pickup request not found');
    if (existing) throw new ConflictError('Pickup already has an active vehicle assignment');

    const remaining = Number(vehicle.maxLoadKg) - Number(vehicle.currentLoadKg);
    if (remaining < Number(pickup.wasteBatch.estimatedWeightKg)) {
      throw new ConflictError('Vehicle load capacity exceeded');
    }

    const assignment = await prisma.vehicleAssignment.create({
      data: {
        vehicleId,
        pickupRequestId,
        collectorId,
        assignedById: req.user!.userId,
      },
    });

    return sendSuccess(res, assignment, 'Vehicle assigned to pickup', 201);
  }
);

// Collector: Start/Update Live GPS Tracking (requires explicit consent)
router.post(
  '/vehicles/:id/gps',
  authenticate,
  requireRole('COLLECTOR', 'ADMIN'),
  gpsUpdateLimiter,
  validate({
    body: z.object({
      latitude: z.coerce.number().min(-90).max(90),
      longitude: z.coerce.number().min(-180).max(180),
      accuracyM: z.coerce.number().min(0).optional(),
      speedKmh: z.coerce.number().min(0).max(200).optional(),
      headingDeg: z.coerce.number().min(0).max(360).optional(),
      consentGranted: z.boolean().default(true),
    }),
  }),
  async (req: Request, res: Response) => {
    if (!req.body.consentGranted) {
      throw new BadRequestError('Explicit driver GPS consent is required');
    }

    const vehicle = await prisma.collectionVehicle.findUnique({
      where: { id: String(req.params.id) },
      include: {
        assignments: { where: { status: 'ACTIVE' } },
        drivers: { take: 1, select: { fullName: true } },
      },
    });
    if (!vehicle) throw new NotFoundError('Vehicle not found');

    const now = new Date();
    const shouldInsertHistory =
      !vehicle.lastLocationAt || now.getTime() - vehicle.lastLocationAt.getTime() >= 4000;

    const updated = await prisma.$transaction(async (tx) => {
      if (shouldInsertHistory) {
        await tx.vehicleLocation.create({
          data: {
            vehicleId: vehicle.id,
            latitude: req.body.latitude,
            longitude: req.body.longitude,
            speedKmh: req.body.speedKmh,
            headingDeg: req.body.headingDeg,
            recordedAt: now,
          },
        });
      }

      return tx.collectionVehicle.update({
        where: { id: vehicle.id },
        data: {
          gpsTrackingActive: true,
          gpsConsentGranted: true,
          lastKnownLat: req.body.latitude,
          lastKnownLng: req.body.longitude,
          lastLocationAt: now,
        },
      });
    }, { maxWait: 10000, timeout: 20000 });

    // Emit live update only to ADMIN and contributors with active pickups on this vehicle
    const io = getIO();
    if (io) {
      const pickupIds = vehicle.assignments.map((a) => a.pickupRequestId);
      const activeBatches =
        pickupIds.length > 0
          ? await prisma.wasteBatch.findMany({
              where: { pickupRequest: { id: { in: pickupIds } } },
              select: {
                id: true,
                contributorId: true,
                pickupLat: true,
                pickupLng: true,
              },
            })
          : [];

      const basePayload = {
        vehicleId: vehicle.id,
        registrationNumber: vehicle.registrationNumber,
        collectorName: vehicle.drivers?.[0]?.fullName || 'Assigned Collector',
        latitude: req.body.latitude,
        longitude: req.body.longitude,
        accuracyM: req.body.accuracyM ?? null,
        lastLocationAt: now.toISOString(),
      };
      io.to('role:ADMIN').emit('vehicle:location', basePayload);

      for (const b of activeBatches) {
        let distanceRemainingKm: number | null = null;
        let etaMinutes: number | null = null;
        if (b.pickupLat && b.pickupLng) {
          distanceRemainingKm = haversineDistanceKm(
            req.body.latitude,
            req.body.longitude,
            Number(b.pickupLat),
            Number(b.pickupLng)
          );
          const speed = req.body.speedKmh && req.body.speedKmh > 5 ? req.body.speedKmh : 28;
          etaMinutes = Math.max(1, Math.round((distanceRemainingKm / speed) * 60));
        }
        io.to(`user:${b.contributorId}`).emit('vehicle:location', {
          ...basePayload,
          batchId: b.id,
          distanceRemainingKm,
          etaMinutes,
        });
      }
    }

    return sendSuccess(res, updated, 'GPS location updated');
  }
);

// Collector/Admin: Stop GPS tracking when pickup completes or cancels
router.post(
  '/vehicles/:id/gps/stop',
  authenticate,
  requireRole('COLLECTOR', 'ADMIN'),
  async (req: Request, res: Response) => {
    const updated = await prisma.collectionVehicle.update({
      where: { id: String(req.params.id) },
      data: { gpsTrackingActive: false },
    });
    return sendSuccess(res, updated, 'GPS tracking stopped');
  }
);

// Route Optimization (OSRM with Haversine estimated fallback)
router.post(
  '/routes/optimize',
  authenticate,
  requireRole('ADMIN', 'COLLECTOR'),
  validate({
    body: z.object({
      vehicleId: z.string().uuid(),
      routeName: z.string().min(2),
      stops: z
        .array(
          z.object({
            stopType: z.enum(['PICKUP', 'COLLECTION_CENTER', 'RECYCLING_FACTORY']),
            facilityId: z.string().uuid().optional(),
            address: z.string().min(2),
            latitude: z.coerce.number(),
            longitude: z.coerce.number(),
          })
        )
        .min(2),
    }),
  }),
  async (req: Request, res: Response) => {
    const { vehicleId, routeName, stops } = req.body;
    // Nearest-neighbor ordering from first stop
    const ordered = [stops[0]];
    const remaining = stops.slice(1);
    while (remaining.length > 0) {
      const last = ordered[ordered.length - 1];
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < remaining.length; i++) {
        const d = haversineDistanceKm(
          last.latitude,
          last.longitude,
          remaining[i].latitude,
          remaining[i].longitude
        );
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      ordered.push(remaining.splice(bestIdx, 1)[0]);
    }

    let totalKm = 0;
    let durationMin = 0;
    let isEstimated = true;

    try {
      const coords = ordered.map((s: any) => `${s.longitude},${s.latitude}`).join(';');
      const osrmRes = await fetch(
        `https://router.project-osrm.org/route/v1/driving/${coords}?overview=false`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (osrmRes.ok) {
        const osrmData = (await osrmRes.json()) as {
          routes?: Array<{ distance: number; duration: number }>;
        };
        if (osrmData.routes?.[0]) {
          totalKm = Number((osrmData.routes[0].distance / 1000).toFixed(2));
          durationMin = Math.round(osrmData.routes[0].duration / 60);
          isEstimated = false;
        }
      }
    } catch {
      // fallback to Haversine sum
    }

    if (totalKm === 0) {
      for (let i = 1; i < ordered.length; i++) {
        totalKm += haversineDistanceKm(
          ordered[i - 1].latitude,
          ordered[i - 1].longitude,
          ordered[i].latitude,
          ordered[i].longitude
        );
      }
      totalKm = Number(totalKm.toFixed(2));
      durationMin = Math.round((totalKm / 30) * 60);
    }

    const route = await prisma.collectionRoute.create({
      data: {
        vehicleId,
        routeName,
        estimatedDistanceKm: totalKm,
        estimatedDurationMin: durationMin,
        isEstimated,
        stops: {
          create: ordered.map((s: any, idx: number) => ({
            stopOrder: idx + 1,
            stopType: s.stopType,
            facilityId: s.facilityId,
            address: s.address,
            latitude: s.latitude,
            longitude: s.longitude,
          })),
        },
      },
      include: { stops: { orderBy: { stopOrder: 'asc' } } },
    });

    return sendSuccess(res, route, 'Route optimized and saved', 201);
  }
);

router.get('/routes', authenticate, requireRole('ADMIN', 'COLLECTOR'), async (_req, res) => {
  const routes = await prisma.collectionRoute.findMany({
    include: {
      vehicle: { select: { registrationNumber: true, vehicleType: true } },
      stops: { orderBy: { stopOrder: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });
  return sendSuccess(res, routes);
});

export default router;
