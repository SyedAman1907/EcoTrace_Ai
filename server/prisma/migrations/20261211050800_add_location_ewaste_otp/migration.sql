-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "FacilityCategory" ADD VALUE 'EWASTE_RECYCLING_CENTER';
ALTER TYPE "FacilityCategory" ADD VALUE 'EWASTE_DISMANTLER';
ALTER TYPE "FacilityCategory" ADD VALUE 'BATTERY_COLLECTION_CENTER';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RegenerationStage" ADD VALUE 'DEVICE_RECEIPT';
ALTER TYPE "RegenerationStage" ADD VALUE 'DATA_HANDLING';
ALTER TYPE "RegenerationStage" ADD VALUE 'DISMANTLING';
ALTER TYPE "RegenerationStage" ADD VALUE 'COMPONENT_SEPARATION';
ALTER TYPE "RegenerationStage" ADD VALUE 'MATERIAL_RECOVERY';
ALTER TYPE "RegenerationStage" ADD VALUE 'DOWNSTREAM_PROCESSING';
ALTER TYPE "RegenerationStage" ADD VALUE 'FINAL_RECOVERY_CONFIRMED';

-- AlterTable
ALTER TABLE "PickupRequest" ADD COLUMN     "collectionOtp" TEXT;

-- AlterTable
ALTER TABLE "RecycledMaterialBatch" ADD COLUMN     "qrDataUrl" TEXT,
ADD COLUMN     "qrToken" TEXT;

-- AlterTable
ALTER TABLE "UserProfile" ADD COLUMN     "country" TEXT DEFAULT 'India',
ADD COLUMN     "geocodeAccuracy" TEXT,
ADD COLUMN     "landmark" TEXT,
ADD COLUMN     "lastLocationUpdate" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "WasteBatch" ADD COLUMN     "enteredWeightUnit" TEXT DEFAULT 'kg',
ADD COLUMN     "enteredWeightValue" DECIMAL(14,3),
ADD COLUMN     "ewasteCategory" TEXT,
ADD COLUMN     "wasteDomain" TEXT DEFAULT 'PLASTIC',
ALTER COLUMN "estimatedWeightKg" SET DATA TYPE DECIMAL(12,6),
ALTER COLUMN "collectedWeightKg" SET DATA TYPE DECIMAL(12,6);

-- CreateIndex
CREATE UNIQUE INDEX "RecycledMaterialBatch_qrToken_key" ON "RecycledMaterialBatch"("qrToken");

