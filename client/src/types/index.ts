export type Role = 'CONTRIBUTOR' | 'COLLECTOR' | 'RECYCLING_CENTER' | 'ADMIN';

export type WasteBatchStatus =
  | 'REGISTERED'
  | 'CLASSIFIED'
  | 'PICKUP_REQUESTED'
  | 'COLLECTOR_ASSIGNED'
  | 'PICKUP_SCHEDULED'
  | 'COLLECTED'
  | 'IN_TRANSIT'
  | 'RECEIVED'
  | 'PROCESSING'
  | 'RECYCLED'
  | 'REWARD_CREDITED'
  | 'MANUAL_REVIEW'
  | 'PICKUP_FAILED'
  | 'PARTIALLY_RECYCLED'
  | 'REJECTED'
  | 'CANCELLED';

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone?: string;
  role: Role;
  status: string;
  emailVerified: boolean;
  referralCode?: string;
  department?: string;
  collector?: {
    id: string;
    isApproved: boolean;
    isAvailable: boolean;
    vehicleType?: string;
    serviceArea?: string;
  } | null;
  recyclingCenter?: {
    id: string;
    isApproved: boolean;
    centerName?: string;
  } | null;
  profile?: {
    address?: string;
    city?: string;
    district?: string;
    state?: string;
    postalCode?: string;
    latitude?: number | string | null;
    longitude?: number | string | null;
    preferredLang?: 'en' | 'te' | 'hi';
    cameraConsent?: boolean;
    locationConsent?: boolean;
  } | null;
}

export interface PlasticType {
  id: string;
  resinCode: number;
  code: string;
  name: string;
  description: string;
  examples: string;
  recyclabilityRating: string;
  preparationTips: string;
}

export interface AIClassificationResult {
  provider: string;
  modelName: string;
  predictedCategory: string;
  confidenceScore: number | null;
  alternativeCategories: string[];
  detectedObjects: string[];
  contaminationIndicators: string[];
  mixedMaterialIndicators: string[];
  imageQualityAssessment: string;
  recyclingRecommendations: string;
  manualVerificationReq: boolean;
  isNonPlastic: boolean;
  isMixedPlastic: boolean;
  advisoryNotice: string;
  serviceAvailable: boolean;
}

export interface TrackingEvent {
  id: string;
  previousStatus: WasteBatchStatus | null;
  newStatus: WasteBatchStatus;
  location?: string | null;
  remarks?: string | null;
  createdAt: string;
  actor?: { fullName: string; role: Role };
}

export interface WasteBatch {
  id: string;
  batchNumber: string;
  title?: string;
  description?: string;
  status: WasteBatchStatus;
  deliveryMode: 'PICKUP' | 'SELF_DELIVERY';
  estimatedWeightKg: string | number;
  collectedWeightKg?: string | number | null;
  receivedWeightKg?: string | number | null;
  recycledWeightKg?: string | number | null;
  rejectedWeightKg?: string | number | null;
  processingLossKg?: string | number | null;
  remainingInventoryKg?: string | number | null;
  isCleanSegregated: boolean;
  pickupAddress?: string | null;
  pickupCity?: string | null;
  createdAt: string;
  updatedAt: string;
  plasticType?: PlasticType | null;
  qrCode?: { qrToken: string; qrDataUrl: string } | null;
  trackingHistory?: TrackingEvent[];
  recyclingCenter?: { centerName: string; city: string; state?: string } | null;
  certificates?: Array<{ certificateNumber: string; issuedAt: string; recycledWeightKg: string | number }>;
}
