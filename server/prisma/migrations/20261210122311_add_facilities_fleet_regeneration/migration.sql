-- CreateEnum
CREATE TYPE "FacilityCategory" AS ENUM ('PLASTIC_COLLECTION_CENTER', 'PLASTIC_RECYCLING_FACTORY', 'PLASTIC_REGENERATION_PLANT', 'GRANULE_MANUFACTURER', 'PET_FLAKES_PRODUCER', 'MATERIAL_RECOVERY_FACILITY', 'SOLID_WASTE_PROCESSING_CENTER', 'SCRAP_DEALER', 'MUNICIPAL_COLLECTION_CENTER', 'AUTHORIZED_DROPOFF_STATION', 'WASTE_COPROCESSING_FACILITY');

-- CreateEnum
CREATE TYPE "RecoveryClassification" AS ENUM ('MATERIAL_RECYCLING', 'CEMENT_COPROCESSING', 'MUNICIPAL_COORDINATION', 'ENERGY_RECOVERY', 'DISPOSAL');

-- CreateEnum
CREATE TYPE "FacilityVerificationStatus" AS ENUM ('PENDING_VERIFICATION', 'VERIFIED_EXTERNAL', 'VERIFIED_PARTNER', 'REJECTED', 'CLOSED');

-- CreateEnum
CREATE TYPE "VehicleCategory" AS ENUM ('MUNICIPAL_VAN', 'PRIVATE_VAN', 'MINI_TRUCK', 'ELECTRIC_VEHICLE', 'COLLECTION_AUTO', 'COMMERCIAL_TRUCK');

-- CreateEnum
CREATE TYPE "RegenerationStage" AS ENUM ('WASTE_RECEIVED', 'PLASTIC_SEGREGATION', 'CLEANING_WASHING', 'SHREDDING', 'FLAKE_PRODUCTION', 'MELTING_EXTRUSION', 'PELLET_GRANULE_PRODUCTION', 'QUALITY_VERIFICATION', 'DISPATCHED');

-- CreateEnum
CREATE TYPE "PartnerCategory" AS ENUM ('MUNICIPAL_AUTHORITY', 'GRAM_PANCHAYAT', 'SCRAP_DEALER', 'PRIVATE_COLLECTOR_BUSINESS', 'RECYCLING_FACTORY', 'REGENERATION_MANUFACTURER');

-- CreateTable
CREATE TABLE "Facility" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "FacilityCategory" NOT NULL,
    "recoveryClassification" "RecoveryClassification" NOT NULL DEFAULT 'MATERIAL_RECYCLING',
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "district" TEXT,
    "state" TEXT NOT NULL,
    "postalCode" TEXT,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "publicPhone" TEXT,
    "publicEmail" TEXT,
    "website" TEXT,
    "publicDropoffAvailable" BOOLEAN,
    "regulatoryRegNumber" TEXT,
    "permitValidUntil" TIMESTAMP(3),
    "verificationStatus" "FacilityVerificationStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "isActivePartner" BOOLEAN NOT NULL DEFAULT false,
    "lastVerifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Facility_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacilitySource" (
    "id" TEXT NOT NULL,
    "facilityId" TEXT NOT NULL,
    "sourceName" TEXT NOT NULL,
    "externalId" TEXT,
    "sourceUrl" TEXT,
    "rawPayload" JSONB,
    "discoveredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FacilitySource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacilityVerification" (
    "id" TEXT NOT NULL,
    "facilityId" TEXT NOT NULL,
    "status" "FacilityVerificationStatus" NOT NULL,
    "verifiedById" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FacilityVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacilityMaterial" (
    "id" TEXT NOT NULL,
    "facilityId" TEXT NOT NULL,
    "plasticCode" TEXT NOT NULL,
    "capabilityNotes" TEXT,

    CONSTRAINT "FacilityMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacilityCapacity" (
    "id" TEXT NOT NULL,
    "facilityId" TEXT NOT NULL,
    "dailyCapacityKg" DECIMAL(12,2),
    "availableCapacityKg" DECIMAL(12,2),
    "storageCapacityKg" DECIMAL(12,2),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FacilityCapacity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FacilityOperatingHours" (
    "id" TEXT NOT NULL,
    "facilityId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "openTime" TEXT,
    "closeTime" TEXT,
    "isClosed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "FacilityOperatingHours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceArea" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "district" TEXT,
    "state" TEXT NOT NULL,
    "postalCodes" TEXT[],
    "centerLat" DECIMAL(10,7),
    "centerLng" DECIMAL(10,7),
    "radiusKm" DECIMAL(6,2) NOT NULL DEFAULT 25,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceArea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MunicipalPartner" (
    "id" TEXT NOT NULL,
    "authorityName" TEXT NOT NULL,
    "authorityType" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "contactPerson" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "contactPhone" TEXT,
    "registrationNumber" TEXT,
    "isApproved" BOOLEAN NOT NULL DEFAULT false,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MunicipalPartner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessPartnership" (
    "id" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "partnerCategory" "PartnerCategory" NOT NULL,
    "contactPerson" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "district" TEXT,
    "state" TEXT NOT NULL,
    "postalCode" TEXT,
    "regulatoryDocRef" TEXT,
    "supportedPlastics" TEXT[],
    "serviceArea" TEXT NOT NULL,
    "dailyCapacityKg" DECIMAL(12,2),
    "vehicleCount" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "rejectionReason" TEXT,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessPartnership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionVehicle" (
    "id" TEXT NOT NULL,
    "registrationNumber" TEXT NOT NULL,
    "vehicleType" "VehicleCategory" NOT NULL,
    "makeModel" TEXT,
    "maxLoadKg" DECIMAL(10,2) NOT NULL,
    "currentLoadKg" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "supportedPlastics" TEXT[],
    "serviceArea" TEXT NOT NULL,
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "isVerified" BOOLEAN NOT NULL DEFAULT false,
    "gpsTrackingActive" BOOLEAN NOT NULL DEFAULT false,
    "gpsConsentGranted" BOOLEAN NOT NULL DEFAULT false,
    "lastKnownLat" DECIMAL(10,7),
    "lastKnownLng" DECIMAL(10,7),
    "lastLocationAt" TIMESTAMP(3),
    "externalGpsProvider" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectionVehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleDriver" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "collectorId" TEXT,
    "fullName" TEXT NOT NULL,
    "licenseNumber" TEXT NOT NULL,
    "phone" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VehicleDriver_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleAssignment" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "pickupRequestId" TEXT NOT NULL,
    "collectorId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "assignedById" TEXT NOT NULL,
    "assignedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "VehicleAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleLocation" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "speedKmh" DECIMAL(6,2),
    "headingDeg" DECIMAL(6,2),
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VehicleLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VehicleMaintenance" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "scheduledDate" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VehicleMaintenance_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionRoute" (
    "id" TEXT NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "routeName" TEXT NOT NULL,
    "estimatedDistanceKm" DECIMAL(8,2),
    "estimatedDurationMin" INTEGER,
    "isEstimated" BOOLEAN NOT NULL DEFAULT true,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectionRoute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RouteStop" (
    "id" TEXT NOT NULL,
    "routeId" TEXT NOT NULL,
    "stopOrder" INTEGER NOT NULL,
    "stopType" TEXT NOT NULL,
    "facilityId" TEXT,
    "address" TEXT NOT NULL,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "estimatedArrivalAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "RouteStop_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecyclingProcess" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "recyclingCenterId" TEXT NOT NULL,
    "stage" "RegenerationStage" NOT NULL,
    "notes" TEXT,
    "evidenceUrls" TEXT[],
    "recordedById" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecyclingProcess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecycledMaterialBatch" (
    "id" TEXT NOT NULL,
    "outputBatchNumber" TEXT NOT NULL,
    "recyclingCenterId" TEXT NOT NULL,
    "inputPlasticCategory" TEXT NOT NULL,
    "outputMaterialType" TEXT NOT NULL,
    "totalInputWeightKg" DECIMAL(10,3) NOT NULL,
    "outputWeightKg" DECIMAL(10,3) NOT NULL,
    "rejectedWeightKg" DECIMAL(10,3) NOT NULL DEFAULT 0,
    "processingLossKg" DECIMAL(10,3) NOT NULL DEFAULT 0,
    "qualityGrade" TEXT,
    "evidenceUrls" TEXT[],
    "massBalanceVerified" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecycledMaterialBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecycledMaterialBatchInput" (
    "id" TEXT NOT NULL,
    "recycledMaterialBatchId" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "contributedWeightKg" DECIMAL(10,3) NOT NULL,

    CONSTRAINT "RecycledMaterialBatchInput_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MaterialDispatch" (
    "id" TEXT NOT NULL,
    "recycledMaterialBatchId" TEXT NOT NULL,
    "manufacturerName" TEXT NOT NULL,
    "destinationCity" TEXT NOT NULL,
    "dispatchedWeightKg" DECIMAL(10,3) NOT NULL,
    "dispatchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MaterialDispatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Facility_city_district_state_idx" ON "Facility"("city", "district", "state");

-- CreateIndex
CREATE INDEX "Facility_latitude_longitude_idx" ON "Facility"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "Facility_verificationStatus_isActivePartner_idx" ON "Facility"("verificationStatus", "isActivePartner");

-- CreateIndex
CREATE INDEX "FacilitySource_facilityId_idx" ON "FacilitySource"("facilityId");

-- CreateIndex
CREATE UNIQUE INDEX "FacilitySource_sourceName_externalId_key" ON "FacilitySource"("sourceName", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "FacilityMaterial_facilityId_plasticCode_key" ON "FacilityMaterial"("facilityId", "plasticCode");

-- CreateIndex
CREATE UNIQUE INDEX "FacilityCapacity_facilityId_key" ON "FacilityCapacity"("facilityId");

-- CreateIndex
CREATE UNIQUE INDEX "FacilityOperatingHours_facilityId_dayOfWeek_key" ON "FacilityOperatingHours"("facilityId", "dayOfWeek");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionVehicle_registrationNumber_key" ON "CollectionVehicle"("registrationNumber");

-- CreateIndex
CREATE INDEX "CollectionVehicle_isAvailable_isVerified_idx" ON "CollectionVehicle"("isAvailable", "isVerified");

-- CreateIndex
CREATE INDEX "CollectionVehicle_serviceArea_idx" ON "CollectionVehicle"("serviceArea");

-- CreateIndex
CREATE INDEX "VehicleAssignment_vehicleId_status_idx" ON "VehicleAssignment"("vehicleId", "status");

-- CreateIndex
CREATE INDEX "VehicleAssignment_pickupRequestId_idx" ON "VehicleAssignment"("pickupRequestId");

-- CreateIndex
CREATE INDEX "VehicleLocation_vehicleId_recordedAt_idx" ON "VehicleLocation"("vehicleId", "recordedAt");

-- CreateIndex
CREATE INDEX "RouteStop_routeId_stopOrder_idx" ON "RouteStop"("routeId", "stopOrder");

-- CreateIndex
CREATE INDEX "RecyclingProcess_wasteBatchId_recordedAt_idx" ON "RecyclingProcess"("wasteBatchId", "recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecycledMaterialBatch_outputBatchNumber_key" ON "RecycledMaterialBatch"("outputBatchNumber");

-- CreateIndex
CREATE UNIQUE INDEX "RecycledMaterialBatchInput_recycledMaterialBatchId_wasteBat_key" ON "RecycledMaterialBatchInput"("recycledMaterialBatchId", "wasteBatchId");

-- AddForeignKey
ALTER TABLE "FacilitySource" ADD CONSTRAINT "FacilitySource_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacilityVerification" ADD CONSTRAINT "FacilityVerification_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacilityMaterial" ADD CONSTRAINT "FacilityMaterial_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacilityCapacity" ADD CONSTRAINT "FacilityCapacity_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FacilityOperatingHours" ADD CONSTRAINT "FacilityOperatingHours_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleDriver" ADD CONSTRAINT "VehicleDriver_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "CollectionVehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleAssignment" ADD CONSTRAINT "VehicleAssignment_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "CollectionVehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleLocation" ADD CONSTRAINT "VehicleLocation_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "CollectionVehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VehicleMaintenance" ADD CONSTRAINT "VehicleMaintenance_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "CollectionVehicle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionRoute" ADD CONSTRAINT "CollectionRoute_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "CollectionVehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteStop" ADD CONSTRAINT "RouteStop_routeId_fkey" FOREIGN KEY ("routeId") REFERENCES "CollectionRoute"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteStop" ADD CONSTRAINT "RouteStop_facilityId_fkey" FOREIGN KEY ("facilityId") REFERENCES "Facility"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecycledMaterialBatchInput" ADD CONSTRAINT "RecycledMaterialBatchInput_recycledMaterialBatchId_fkey" FOREIGN KEY ("recycledMaterialBatchId") REFERENCES "RecycledMaterialBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MaterialDispatch" ADD CONSTRAINT "MaterialDispatch_recycledMaterialBatchId_fkey" FOREIGN KEY ("recycledMaterialBatchId") REFERENCES "RecycledMaterialBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;
