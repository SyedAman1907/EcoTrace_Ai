-- AlterTable
ALTER TABLE "PickupRequest" ADD COLUMN     "district" TEXT,
ADD COLUMN     "postalCode" TEXT,
ADD COLUMN     "state" TEXT;

-- AlterTable
ALTER TABLE "RecyclingCenter" ALTER COLUMN "latitude" DROP NOT NULL,
ALTER COLUMN "longitude" DROP NOT NULL;

-- AlterTable
ALTER TABLE "UserProfile" ADD COLUMN     "district" TEXT;

-- AlterTable
ALTER TABLE "WasteBatch" ADD COLUMN     "pickupDistrict" TEXT,
ADD COLUMN     "pickupPostalCode" TEXT,
ADD COLUMN     "pickupState" TEXT;
