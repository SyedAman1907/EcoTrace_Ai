-- CreateEnum
CREATE TYPE "Role" AS ENUM ('CONTRIBUTOR', 'COLLECTOR', 'RECYCLING_CENTER', 'ADMIN');

-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('PENDING_VERIFICATION', 'PENDING_APPROVAL', 'ACTIVE', 'REJECTED', 'SUSPENDED', 'DEACTIVATED');

-- CreateEnum
CREATE TYPE "WasteBatchStatus" AS ENUM ('REGISTERED', 'CLASSIFIED', 'PICKUP_REQUESTED', 'COLLECTOR_ASSIGNED', 'PICKUP_SCHEDULED', 'COLLECTED', 'IN_TRANSIT', 'RECEIVED', 'PROCESSING', 'RECYCLED', 'REWARD_CREDITED', 'MANUAL_REVIEW', 'PICKUP_FAILED', 'PARTIALLY_RECYCLED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DeliveryMode" AS ENUM ('PICKUP', 'SELF_DELIVERY');

-- CreateEnum
CREATE TYPE "PickupStatus" AS ENUM ('REQUESTED', 'ASSIGNED', 'SCHEDULED', 'ACCEPTED', 'REJECTED_BY_COLLECTOR', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AssignmentStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'COMPLETED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "FraudSeverity" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "FraudAlertStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED_VALID', 'RESOLVED_FRAUD', 'DISMISSED');

-- CreateEnum
CREATE TYPE "RewardTransactionType" AS ENUM ('EARNED_RECYCLING', 'BONUS_SEGREGATION', 'BONUS_MILESTONE', 'BONUS_CHALLENGE', 'BONUS_REFERRAL', 'REDEEMED', 'ADMIN_ADJUSTMENT');

-- CreateEnum
CREATE TYPE "RedemptionStatus" AS ENUM ('PENDING', 'APPROVED', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "ComplaintStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "OrganizationType" AS ENUM ('COLLEGE', 'SCHOOL', 'RESIDENTIAL_COMMUNITY', 'CORPORATE', 'MUNICIPAL', 'OTHER');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "phone" TEXT,
    "role" "Role" NOT NULL DEFAULT 'CONTRIBUTOR',
    "status" "AccountStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "emailVerifyToken" TEXT,
    "resetPasswordToken" TEXT,
    "resetPasswordExpiresAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "referralCode" TEXT,
    "referredById" TEXT,
    "organizationId" TEXT,
    "department" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "avatarUrl" TEXT,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "postalCode" TEXT,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "preferredLang" TEXT NOT NULL DEFAULT 'en',
    "cameraConsent" BOOLEAN NOT NULL DEFAULT false,
    "locationConsent" BOOLEAN NOT NULL DEFAULT false,
    "emailNotify" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "OrganizationType" NOT NULL DEFAULT 'OTHER',
    "code" TEXT NOT NULL,
    "address" TEXT,
    "city" TEXT,
    "state" TEXT,
    "contactEmail" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Collector" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "vehicleType" TEXT NOT NULL,
    "vehicleNumber" TEXT,
    "maxCapacityKg" DECIMAL(10,2) NOT NULL,
    "currentLoadKg" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "dailyTargetKg" DECIMAL(10,2) NOT NULL DEFAULT 100,
    "serviceArea" TEXT NOT NULL,
    "serviceRadiusKm" DECIMAL(6,2) NOT NULL DEFAULT 15,
    "currentLat" DECIMAL(10,7),
    "currentLng" DECIMAL(10,7),
    "isAvailable" BOOLEAN NOT NULL DEFAULT true,
    "isApproved" BOOLEAN NOT NULL DEFAULT false,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "rating" DECIMAL(3,2) NOT NULL DEFAULT 5.0,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Collector_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecyclingCenter" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "centerName" TEXT NOT NULL,
    "registrationNumber" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "postalCode" TEXT,
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "supportedPlastics" TEXT[],
    "storageCapacityKg" DECIMAL(12,2) NOT NULL,
    "currentStorageKg" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "dailyCapacityKg" DECIMAL(12,2) NOT NULL,
    "isOperational" BOOLEAN NOT NULL DEFAULT true,
    "isApproved" BOOLEAN NOT NULL DEFAULT false,
    "approvedAt" TIMESTAMP(3),
    "approvedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecyclingCenter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlasticType" (
    "id" TEXT NOT NULL,
    "resinCode" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "examples" TEXT NOT NULL,
    "recyclabilityRating" TEXT NOT NULL,
    "preparationTips" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlasticType_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WasteBatch" (
    "id" TEXT NOT NULL,
    "batchNumber" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "plasticTypeId" TEXT,
    "recyclingCenterId" TEXT,
    "deliveryMode" "DeliveryMode" NOT NULL DEFAULT 'PICKUP',
    "status" "WasteBatchStatus" NOT NULL DEFAULT 'REGISTERED',
    "title" TEXT,
    "description" TEXT,
    "itemCount" INTEGER,
    "estimatedWeightKg" DECIMAL(10,3) NOT NULL,
    "collectedWeightKg" DECIMAL(10,3),
    "receivedWeightKg" DECIMAL(10,3),
    "recycledWeightKg" DECIMAL(10,3),
    "rejectedWeightKg" DECIMAL(10,3),
    "processingLossKg" DECIMAL(10,3),
    "remainingInventoryKg" DECIMAL(10,3),
    "segregationQuality" TEXT,
    "isCleanSegregated" BOOLEAN NOT NULL DEFAULT false,
    "pickupAddress" TEXT,
    "pickupCity" TEXT,
    "pickupLat" DECIMAL(10,7),
    "pickupLng" DECIMAL(10,7),
    "preferredPickupAt" TIMESTAMP(3),
    "fraudRiskScore" INTEGER NOT NULL DEFAULT 0,
    "requiresManualReview" BOOLEAN NOT NULL DEFAULT false,
    "rewardCredited" BOOLEAN NOT NULL DEFAULT false,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WasteBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WasteBatchMaterial" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "plasticTypeId" TEXT NOT NULL,
    "estimatedWeightKg" DECIMAL(10,3) NOT NULL,
    "receivedWeightKg" DECIMAL(10,3),
    "recycledWeightKg" DECIMAL(10,3),
    "rejectedWeightKg" DECIMAL(10,3),
    "processingLossKg" DECIMAL(10,3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WasteBatchMaterial_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WasteImage" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "publicId" TEXT,
    "imageHash" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "purpose" TEXT NOT NULL DEFAULT 'REGISTRATION',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WasteImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AIPrediction" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "modelName" TEXT NOT NULL,
    "predictedCategory" TEXT NOT NULL,
    "confidenceScore" DECIMAL(5,4),
    "alternativeCategories" JSONB,
    "detectedObjects" JSONB,
    "contaminationIndicators" JSONB,
    "mixedMaterialIndicators" JSONB,
    "imageQualityAssessment" TEXT,
    "recyclingRecommendations" TEXT,
    "manualVerificationReq" BOOLEAN NOT NULL DEFAULT true,
    "isNonPlastic" BOOLEAN NOT NULL DEFAULT false,
    "isMixedPlastic" BOOLEAN NOT NULL DEFAULT false,
    "rawResponse" JSONB,
    "latencyMs" INTEGER,
    "userConfirmedCategory" TEXT,
    "correctedById" TEXT,
    "correctionNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AIPrediction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QRCode" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "qrToken" TEXT NOT NULL,
    "qrDataUrl" TEXT NOT NULL,
    "scanCount" INTEGER NOT NULL DEFAULT 0,
    "lastScannedAt" TIMESTAMP(3),
    "lastScannedBy" TEXT,
    "isRevoked" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "QRCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickupRequest" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "status" "PickupStatus" NOT NULL DEFAULT 'REQUESTED',
    "address" TEXT NOT NULL,
    "city" TEXT,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "preferredDate" TIMESTAMP(3) NOT NULL,
    "scheduledDate" TIMESTAMP(3),
    "notes" TEXT,
    "failureReason" TEXT,
    "rescheduleCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PickupRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectorAssignment" (
    "id" TEXT NOT NULL,
    "pickupRequestId" TEXT NOT NULL,
    "collectorId" TEXT NOT NULL,
    "status" "AssignmentStatus" NOT NULL DEFAULT 'PENDING',
    "recommendationScore" DECIMAL(5,2),
    "estimatedDistanceKm" DECIMAL(8,2),
    "isManualOverride" BOOLEAN NOT NULL DEFAULT false,
    "assignedById" TEXT,
    "respondedAt" TIMESTAMP(3),
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectorAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionRecord" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "collectorId" TEXT NOT NULL,
    "verifiedCategory" TEXT NOT NULL,
    "measuredWeightKg" DECIMAL(10,3) NOT NULL,
    "evidenceUrls" TEXT[],
    "gpsLat" DECIMAL(10,7),
    "gpsLng" DECIMAL(10,7),
    "receiptNumber" TEXT NOT NULL,
    "notes" TEXT,
    "offlineSynced" BOOLEAN NOT NULL DEFAULT false,
    "collectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryRecord" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "collectorId" TEXT,
    "recyclingCenterId" TEXT NOT NULL,
    "dispatchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMP(3),
    "routeDistanceKm" DECIMAL(8,2),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecyclingRecord" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "recyclingCenterId" TEXT NOT NULL,
    "confirmedCategory" TEXT NOT NULL,
    "receivedWeightKg" DECIMAL(10,3) NOT NULL,
    "recycledWeightKg" DECIMAL(10,3) NOT NULL,
    "rejectedWeightKg" DECIMAL(10,3) NOT NULL,
    "processingLossKg" DECIMAL(10,3) NOT NULL,
    "remainingInventoryKg" DECIMAL(10,3) NOT NULL,
    "contaminationNotes" TEXT,
    "discrepancyFlagged" BOOLEAN NOT NULL DEFAULT false,
    "discrepancyReason" TEXT,
    "massBalanceVerified" BOOLEAN NOT NULL DEFAULT false,
    "evidenceUrls" TEXT[],
    "recyclingMethod" TEXT NOT NULL DEFAULT 'MECHANICAL',
    "processedById" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecyclingRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecyclingInventory" (
    "id" TEXT NOT NULL,
    "recyclingCenterId" TEXT NOT NULL,
    "plasticTypeId" TEXT NOT NULL,
    "availableWeightKg" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "totalReceivedKg" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "totalRecycledKg" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecyclingInventory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrackingHistory" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "previousStatus" "WasteBatchStatus",
    "newStatus" "WasteBatchStatus" NOT NULL,
    "actorId" TEXT NOT NULL,
    "location" TEXT,
    "remarks" TEXT,
    "evidenceUrls" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TrackingHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardRule" (
    "id" TEXT NOT NULL,
    "plasticTypeId" TEXT NOT NULL,
    "pointsPerKg" DECIMAL(8,2) NOT NULL,
    "cleanSegregationBonusPct" DECIMAL(5,2) NOT NULL DEFAULT 10,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardWallet" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "balancePoints" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "lifetimeEarned" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "lifetimeRedeemed" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardWallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardTransaction" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "wasteBatchId" TEXT,
    "type" "RewardTransactionType" NOT NULL,
    "points" DECIMAL(12,2) NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RewardTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RewardRedemption" (
    "id" TEXT NOT NULL,
    "walletId" TEXT NOT NULL,
    "pointsSpent" DECIMAL(12,2) NOT NULL,
    "rewardTitle" TEXT NOT NULL,
    "couponCode" TEXT,
    "status" "RedemptionStatus" NOT NULL DEFAULT 'PENDING',
    "processedById" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RewardRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnvironmentalFactor" (
    "id" TEXT NOT NULL,
    "plasticTypeId" TEXT NOT NULL,
    "recyclingMethod" TEXT NOT NULL DEFAULT 'MECHANICAL',
    "metricType" TEXT NOT NULL,
    "factorValue" DECIMAL(10,4) NOT NULL,
    "unit" TEXT NOT NULL,
    "sourceReference" TEXT NOT NULL,
    "effectiveDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EnvironmentalFactor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EnvironmentalImpact" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "recycledWeightKg" DECIMAL(10,3) NOT NULL,
    "co2eAvoidedKg" DECIMAL(12,4) NOT NULL,
    "energySavedKwh" DECIMAL(12,4) NOT NULL,
    "virginPlasticDisplacedKg" DECIMAL(12,4) NOT NULL,
    "landfillDivertedKg" DECIMAL(12,4) NOT NULL,
    "factorSnapshot" JSONB NOT NULL,
    "calculatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EnvironmentalImpact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FraudAlert" (
    "id" TEXT NOT NULL,
    "wasteBatchId" TEXT,
    "userId" TEXT,
    "riskScore" INTEGER NOT NULL,
    "severity" "FraudSeverity" NOT NULL,
    "status" "FraudAlertStatus" NOT NULL DEFAULT 'OPEN',
    "anomalies" JSONB NOT NULL,
    "explanation" TEXT NOT NULL,
    "recommendedAction" TEXT NOT NULL,
    "aiExplanation" TEXT,
    "reviewedById" TEXT,
    "reviewNotes" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FraudAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecyclingChallenge" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "organizationId" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "targetWeightKg" DECIMAL(12,2) NOT NULL,
    "bonusPoints" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "badgeName" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecyclingChallenge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChallengeParticipant" (
    "id" TEXT NOT NULL,
    "challengeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "verifiedWeightKg" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "rewardClaimed" BOOLEAN NOT NULL DEFAULT false,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChallengeParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Certificate" (
    "id" TEXT NOT NULL,
    "certificateNumber" TEXT NOT NULL,
    "verificationToken" TEXT NOT NULL,
    "wasteBatchId" TEXT NOT NULL,
    "contributorId" TEXT NOT NULL,
    "recyclingCenterId" TEXT NOT NULL,
    "plasticCategory" TEXT NOT NULL,
    "recycledWeightKg" DECIMAL(10,3) NOT NULL,
    "issuedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Certificate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Complaint" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "assignedToId" TEXT,
    "subject" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "ComplaintStatus" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Complaint_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "ipAddress" TEXT,
    "userAgent" TEXT,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RefreshToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "replacedBy" TEXT,
    "userAgent" TEXT,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailVerificationToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailVerificationToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordResetToken" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetToken_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SystemSetting" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "description" TEXT,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemSetting_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_referralCode_key" ON "User"("referralCode");

-- CreateIndex
CREATE INDEX "User_email_idx" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_status_idx" ON "User"("role", "status");

-- CreateIndex
CREATE INDEX "User_organizationId_idx" ON "User"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "UserProfile_userId_key" ON "UserProfile"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_code_key" ON "Organization"("code");

-- CreateIndex
CREATE INDEX "Organization_code_idx" ON "Organization"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Collector_userId_key" ON "Collector"("userId");

-- CreateIndex
CREATE INDEX "Collector_isAvailable_isApproved_idx" ON "Collector"("isAvailable", "isApproved");

-- CreateIndex
CREATE INDEX "Collector_serviceArea_idx" ON "Collector"("serviceArea");

-- CreateIndex
CREATE UNIQUE INDEX "RecyclingCenter_userId_key" ON "RecyclingCenter"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "RecyclingCenter_registrationNumber_key" ON "RecyclingCenter"("registrationNumber");

-- CreateIndex
CREATE INDEX "RecyclingCenter_city_isOperational_isApproved_idx" ON "RecyclingCenter"("city", "isOperational", "isApproved");

-- CreateIndex
CREATE UNIQUE INDEX "PlasticType_resinCode_key" ON "PlasticType"("resinCode");

-- CreateIndex
CREATE UNIQUE INDEX "PlasticType_code_key" ON "PlasticType"("code");

-- CreateIndex
CREATE UNIQUE INDEX "WasteBatch_batchNumber_key" ON "WasteBatch"("batchNumber");

-- CreateIndex
CREATE INDEX "WasteBatch_batchNumber_idx" ON "WasteBatch"("batchNumber");

-- CreateIndex
CREATE INDEX "WasteBatch_contributorId_status_idx" ON "WasteBatch"("contributorId", "status");

-- CreateIndex
CREATE INDEX "WasteBatch_status_createdAt_idx" ON "WasteBatch"("status", "createdAt");

-- CreateIndex
CREATE INDEX "WasteBatch_recyclingCenterId_idx" ON "WasteBatch"("recyclingCenterId");

-- CreateIndex
CREATE UNIQUE INDEX "WasteBatchMaterial_wasteBatchId_plasticTypeId_key" ON "WasteBatchMaterial"("wasteBatchId", "plasticTypeId");

-- CreateIndex
CREATE INDEX "WasteImage_imageHash_idx" ON "WasteImage"("imageHash");

-- CreateIndex
CREATE INDEX "WasteImage_wasteBatchId_idx" ON "WasteImage"("wasteBatchId");

-- CreateIndex
CREATE INDEX "AIPrediction_wasteBatchId_idx" ON "AIPrediction"("wasteBatchId");

-- CreateIndex
CREATE UNIQUE INDEX "QRCode_wasteBatchId_key" ON "QRCode"("wasteBatchId");

-- CreateIndex
CREATE UNIQUE INDEX "QRCode_qrToken_key" ON "QRCode"("qrToken");

-- CreateIndex
CREATE INDEX "QRCode_qrToken_idx" ON "QRCode"("qrToken");

-- CreateIndex
CREATE UNIQUE INDEX "PickupRequest_wasteBatchId_key" ON "PickupRequest"("wasteBatchId");

-- CreateIndex
CREATE INDEX "PickupRequest_status_preferredDate_idx" ON "PickupRequest"("status", "preferredDate");

-- CreateIndex
CREATE INDEX "CollectorAssignment_collectorId_status_idx" ON "CollectorAssignment"("collectorId", "status");

-- CreateIndex
CREATE INDEX "CollectorAssignment_pickupRequestId_idx" ON "CollectorAssignment"("pickupRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionRecord_wasteBatchId_key" ON "CollectionRecord"("wasteBatchId");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionRecord_receiptNumber_key" ON "CollectionRecord"("receiptNumber");

-- CreateIndex
CREATE INDEX "CollectionRecord_collectorId_collectedAt_idx" ON "CollectionRecord"("collectorId", "collectedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryRecord_wasteBatchId_key" ON "DeliveryRecord"("wasteBatchId");

-- CreateIndex
CREATE INDEX "RecyclingRecord_wasteBatchId_idx" ON "RecyclingRecord"("wasteBatchId");

-- CreateIndex
CREATE INDEX "RecyclingRecord_recyclingCenterId_completedAt_idx" ON "RecyclingRecord"("recyclingCenterId", "completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RecyclingInventory_recyclingCenterId_plasticTypeId_key" ON "RecyclingInventory"("recyclingCenterId", "plasticTypeId");

-- CreateIndex
CREATE INDEX "TrackingHistory_wasteBatchId_createdAt_idx" ON "TrackingHistory"("wasteBatchId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RewardRule_plasticTypeId_key" ON "RewardRule"("plasticTypeId");

-- CreateIndex
CREATE UNIQUE INDEX "RewardWallet_userId_key" ON "RewardWallet"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "RewardTransaction_idempotencyKey_key" ON "RewardTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "RewardTransaction_walletId_createdAt_idx" ON "RewardTransaction"("walletId", "createdAt");

-- CreateIndex
CREATE INDEX "RewardTransaction_wasteBatchId_idx" ON "RewardTransaction"("wasteBatchId");

-- CreateIndex
CREATE UNIQUE INDEX "RewardRedemption_couponCode_key" ON "RewardRedemption"("couponCode");

-- CreateIndex
CREATE UNIQUE INDEX "EnvironmentalFactor_plasticTypeId_recyclingMethod_metricTyp_key" ON "EnvironmentalFactor"("plasticTypeId", "recyclingMethod", "metricType");

-- CreateIndex
CREATE INDEX "EnvironmentalImpact_wasteBatchId_idx" ON "EnvironmentalImpact"("wasteBatchId");

-- CreateIndex
CREATE INDEX "FraudAlert_status_severity_idx" ON "FraudAlert"("status", "severity");

-- CreateIndex
CREATE INDEX "FraudAlert_wasteBatchId_idx" ON "FraudAlert"("wasteBatchId");

-- CreateIndex
CREATE INDEX "RecyclingChallenge_isActive_startDate_endDate_idx" ON "RecyclingChallenge"("isActive", "startDate", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "ChallengeParticipant_challengeId_userId_key" ON "ChallengeParticipant"("challengeId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_certificateNumber_key" ON "Certificate"("certificateNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Certificate_verificationToken_key" ON "Certificate"("verificationToken");

-- CreateIndex
CREATE INDEX "Certificate_certificateNumber_idx" ON "Certificate"("certificateNumber");

-- CreateIndex
CREATE INDEX "Certificate_verificationToken_idx" ON "Certificate"("verificationToken");

-- CreateIndex
CREATE INDEX "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "Complaint_status_userId_idx" ON "Complaint"("status", "userId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_userId_idx" ON "RefreshToken"("userId");

-- CreateIndex
CREATE INDEX "RefreshToken_expiresAt_idx" ON "RefreshToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "EmailVerificationToken_tokenHash_key" ON "EmailVerificationToken"("tokenHash");

-- CreateIndex
CREATE INDEX "EmailVerificationToken_userId_idx" ON "EmailVerificationToken"("userId");

-- CreateIndex
CREATE INDEX "EmailVerificationToken_expiresAt_idx" ON "EmailVerificationToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "PasswordResetToken_tokenHash_key" ON "PasswordResetToken"("tokenHash");

-- CreateIndex
CREATE INDEX "PasswordResetToken_userId_idx" ON "PasswordResetToken"("userId");

-- CreateIndex
CREATE INDEX "PasswordResetToken_expiresAt_idx" ON "PasswordResetToken"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "SystemSetting_key_key" ON "SystemSetting"("key");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_referredById_fkey" FOREIGN KEY ("referredById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Collector" ADD CONSTRAINT "Collector_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecyclingCenter" ADD CONSTRAINT "RecyclingCenter_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WasteBatch" ADD CONSTRAINT "WasteBatch_contributorId_fkey" FOREIGN KEY ("contributorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WasteBatch" ADD CONSTRAINT "WasteBatch_plasticTypeId_fkey" FOREIGN KEY ("plasticTypeId") REFERENCES "PlasticType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WasteBatch" ADD CONSTRAINT "WasteBatch_recyclingCenterId_fkey" FOREIGN KEY ("recyclingCenterId") REFERENCES "RecyclingCenter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WasteBatchMaterial" ADD CONSTRAINT "WasteBatchMaterial_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WasteBatchMaterial" ADD CONSTRAINT "WasteBatchMaterial_plasticTypeId_fkey" FOREIGN KEY ("plasticTypeId") REFERENCES "PlasticType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WasteImage" ADD CONSTRAINT "WasteImage_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIPrediction" ADD CONSTRAINT "AIPrediction_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AIPrediction" ADD CONSTRAINT "AIPrediction_correctedById_fkey" FOREIGN KEY ("correctedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QRCode" ADD CONSTRAINT "QRCode_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PickupRequest" ADD CONSTRAINT "PickupRequest_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectorAssignment" ADD CONSTRAINT "CollectorAssignment_pickupRequestId_fkey" FOREIGN KEY ("pickupRequestId") REFERENCES "PickupRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectorAssignment" ADD CONSTRAINT "CollectorAssignment_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "Collector"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionRecord" ADD CONSTRAINT "CollectionRecord_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CollectionRecord" ADD CONSTRAINT "CollectionRecord_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "Collector"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "DeliveryRecord_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "DeliveryRecord_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "Collector"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryRecord" ADD CONSTRAINT "DeliveryRecord_recyclingCenterId_fkey" FOREIGN KEY ("recyclingCenterId") REFERENCES "RecyclingCenter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecyclingRecord" ADD CONSTRAINT "RecyclingRecord_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecyclingRecord" ADD CONSTRAINT "RecyclingRecord_recyclingCenterId_fkey" FOREIGN KEY ("recyclingCenterId") REFERENCES "RecyclingCenter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecyclingInventory" ADD CONSTRAINT "RecyclingInventory_recyclingCenterId_fkey" FOREIGN KEY ("recyclingCenterId") REFERENCES "RecyclingCenter"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecyclingInventory" ADD CONSTRAINT "RecyclingInventory_plasticTypeId_fkey" FOREIGN KEY ("plasticTypeId") REFERENCES "PlasticType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingHistory" ADD CONSTRAINT "TrackingHistory_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrackingHistory" ADD CONSTRAINT "TrackingHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardRule" ADD CONSTRAINT "RewardRule_plasticTypeId_fkey" FOREIGN KEY ("plasticTypeId") REFERENCES "PlasticType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardWallet" ADD CONSTRAINT "RewardWallet_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "RewardWallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardTransaction" ADD CONSTRAINT "RewardTransaction_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "RewardWallet"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvironmentalFactor" ADD CONSTRAINT "EnvironmentalFactor_plasticTypeId_fkey" FOREIGN KEY ("plasticTypeId") REFERENCES "PlasticType"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EnvironmentalImpact" ADD CONSTRAINT "EnvironmentalImpact_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FraudAlert" ADD CONSTRAINT "FraudAlert_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FraudAlert" ADD CONSTRAINT "FraudAlert_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecyclingChallenge" ADD CONSTRAINT "RecyclingChallenge_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeParticipant" ADD CONSTRAINT "ChallengeParticipant_challengeId_fkey" FOREIGN KEY ("challengeId") REFERENCES "RecyclingChallenge"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChallengeParticipant" ADD CONSTRAINT "ChallengeParticipant_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_wasteBatchId_fkey" FOREIGN KEY ("wasteBatchId") REFERENCES "WasteBatch"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_contributorId_fkey" FOREIGN KEY ("contributorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Certificate" ADD CONSTRAINT "Certificate_recyclingCenterId_fkey" FOREIGN KEY ("recyclingCenterId") REFERENCES "RecyclingCenter"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Complaint" ADD CONSTRAINT "Complaint_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RefreshToken" ADD CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailVerificationToken" ADD CONSTRAINT "EmailVerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordResetToken" ADD CONSTRAINT "PasswordResetToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
