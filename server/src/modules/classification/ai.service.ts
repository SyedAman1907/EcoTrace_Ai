import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { sha256 } from '../../utils/crypto';

export type WasteDomain =
  | 'PLASTIC'
  | 'ELECTRONIC'
  | 'BATTERY'
  | 'MIXED'
  | 'NON_SUPPORTED'
  | 'UNKNOWN';

export type EWasteCategory =
  | 'MOBILE_PHONE'
  | 'LAPTOP'
  | 'DESKTOP_COMPUTER'
  | 'KEYBOARD'
  | 'CHARGER'
  | 'CABLE'
  | 'CIRCUIT_BOARD'
  | 'MONITOR'
  | 'TELEVISION'
  | 'SMALL_APPLIANCE'
  | 'BATTERY'
  | 'OTHER_EWASTE';

export type AICategory =
  | 'PET'
  | 'HDPE'
  | 'PVC'
  | 'LDPE'
  | 'PP'
  | 'PS'
  | 'OTHER'
  | 'UNKNOWN'
  | 'NON_PLASTIC'
  | 'MIXED_PLASTIC';

export type AIErrorCategory =
  | 'NONE'
  | 'NOT_CONFIGURED'
  | 'TIMEOUT'
  | 'QUOTA_EXCEEDED'
  | 'UNSUPPORTED_MODEL'
  | 'INVALID_CREDENTIALS'
  | 'INVALID_RESPONSE'
  | 'SERVICE_UNAVAILABLE';

export interface AIClassificationResult {
  provider: 'GEMINI_VISION' | 'MANUAL_FALLBACK';
  modelName: string;
  wasteDomain: WasteDomain;
  ewasteCategory: EWasteCategory | null;
  predictedCategory: AICategory;
  detectedObjectName: string;
  suggestedTitle: string;
  resinCode: number | null;
  resinCodeVisible: boolean;
  objectCount: number;
  certaintyLabel: 'HIGH' | 'MEDIUM' | 'LOW' | 'PROVISIONAL';
  recyclability: 'HIGH' | 'MEDIUM' | 'LOW';
  confidenceScore: number | null;
  alternativeCategories: string[];
  detectedObjects: string[];
  multiObjectBreakdown: Array<{ objectName: string; count: number; suggestedCategory: string }>;
  potentialRecycledProducts: string[];
  estimatedWeightRange: { minKg: number; maxKg: number; disclaimer: string } | null;
  qualityAssessment: {
    condition: string;
    visibleDirt: boolean;
    foodContamination: boolean;
    mixedMaterials: boolean;
    damagedPlastic: boolean;
    labelsAndCaps: boolean;
    physicalInspectionRequired: boolean;
  };
  contaminationIndicators: string[];
  mixedMaterialIndicators: string[];
  imageQualityAssessment: 'GOOD' | 'ACCEPTABLE' | 'POOR';
  recyclingRecommendations: string;
  dataPrivacyReminder: string | null;
  specialHandlingRequired: boolean;
  suggestedFacilityCategory: string;
  manualVerificationReq: boolean;
  isNonPlastic: boolean;
  isMixedPlastic: boolean;
  latencyMs: number;
  cached: boolean;
  errorCategory: AIErrorCategory;
  advisoryNotice: string;
  serviceAvailable: boolean;
}

const VALID_CATEGORIES: readonly AICategory[] = [
  'PET',
  'HDPE',
  'PVC',
  'LDPE',
  'PP',
  'PS',
  'OTHER',
  'UNKNOWN',
  'NON_PLASTIC',
  'MIXED_PLASTIC',
];

const VALID_EWASTE_CATEGORIES: readonly EWasteCategory[] = [
  'MOBILE_PHONE',
  'LAPTOP',
  'DESKTOP_COMPUTER',
  'KEYBOARD',
  'CHARGER',
  'CABLE',
  'CIRCUIT_BOARD',
  'MONITOR',
  'TELEVISION',
  'SMALL_APPLIANCE',
  'BATTERY',
  'OTHER_EWASTE',
];

const SYSTEM_PROMPT = `You are an AI visual waste triage assistant for EcoTrace AI (covering both Plastic Waste and Electronic/Battery Waste).
Analyze the provided image of waste items.
IMPORTANT RULES:
- Photographs alone cannot reliably determine exact polymer chemistry or detect hazardous chemicals. Treat your output as advisory only.
- First determine wasteDomain: "PLASTIC", "ELECTRONIC", "BATTERY", "MIXED", "NON_SUPPORTED", or "UNKNOWN".
- If plastic: identify suggested resin category (PET, HDPE, PVC, LDPE, PP, PS, OTHER, MIXED_PLASTIC), prioritizing visible resin codes (1-7). If resin code is not visible, note it is provisional in recyclingRecommendations.
- If electronic or battery: set ewasteCategory to one of MOBILE_PHONE, LAPTOP, DESKTOP_COMPUTER, KEYBOARD, CHARGER, CABLE, CIRCUIT_BOARD, MONITOR, TELEVISION, SMALL_APPLIANCE, BATTERY, OTHER_EWASTE, and set predictedCategory to "OTHER".
- For storage-capable electronics (phones, laptops, desktops), include a dataPrivacyReminder to wipe personal data before handover.
- Do NOT fabricate confidence scores; set confidenceScore to null unless visually clear.
- Do NOT claim to detect hazardous chemicals from ordinary photos.

Return ONLY valid JSON with this exact schema:
{
  "wasteDomain": "PLASTIC" | "ELECTRONIC" | "BATTERY" | "MIXED" | "NON_SUPPORTED" | "UNKNOWN",
  "ewasteCategory": "MOBILE_PHONE" | "LAPTOP" | "DESKTOP_COMPUTER" | "KEYBOARD" | "CHARGER" | "CABLE" | "CIRCUIT_BOARD" | "MONITOR" | "TELEVISION" | "SMALL_APPLIANCE" | "BATTERY" | "OTHER_EWASTE" | null,
  "predictedCategory": "PET" | "HDPE" | "PVC" | "LDPE" | "PP" | "PS" | "OTHER" | "UNKNOWN" | "NON_PLASTIC" | "MIXED_PLASTIC",
  "detectedObjectName": string,
  "suggestedTitle": string,
  "resinCode": number | null,
  "resinCodeVisible": boolean,
  "objectCount": number,
  "certaintyLabel": "HIGH" | "MEDIUM" | "LOW" | "PROVISIONAL",
  "recyclability": "HIGH" | "MEDIUM" | "LOW",
  "confidenceScore": number | null,
  "alternativeCategories": string[],
  "detectedObjects": string[],
  "multiObjectBreakdown": [{ "objectName": string, "count": number, "suggestedCategory": string }],
  "potentialRecycledProducts": string[],
  "estimatedWeightRangeKg": { "minKg": number, "maxKg": number } | null,
  "qualityAssessment": {
    "condition": string,
    "visibleDirt": boolean,
    "foodContamination": boolean,
    "mixedMaterials": boolean,
    "damagedPlastic": boolean,
    "labelsAndCaps": boolean
  },
  "contaminationIndicators": string[],
  "mixedMaterialIndicators": string[],
  "imageQualityAssessment": "GOOD" | "ACCEPTABLE" | "POOR",
  "recyclingRecommendations": string,
  "dataPrivacyReminder": string | null,
  "specialHandlingRequired": boolean,
  "suggestedFacilityCategory": string,
  "manualVerificationReq": boolean,
  "isNonPlastic": boolean,
  "isMixedPlastic": boolean
}`;

function categorizeGeminiError(err: Error): { category: AIErrorCategory; retryable: boolean } {
  const msg = err.message.toLowerCase();
  if (msg.includes('timed out') || msg.includes('abort')) {
    return { category: 'TIMEOUT', retryable: true };
  }
  if (msg.includes('429') || msg.includes('quota') || msg.includes('rate limit')) {
    return { category: 'QUOTA_EXCEEDED', retryable: false };
  }
  if (msg.includes('404') || msg.includes('no longer available') || msg.includes('not found')) {
    return { category: 'UNSUPPORTED_MODEL', retryable: false };
  }
  if (msg.includes('401') || msg.includes('403') || msg.includes('api key')) {
    return { category: 'INVALID_CREDENTIALS', retryable: false };
  }
  if (msg.includes('json')) {
    return { category: 'INVALID_RESPONSE', retryable: true };
  }
  return { category: 'SERVICE_UNAVAILABLE', retryable: true };
}

class AIClassificationService {
  private genAI: GoogleGenerativeAI | null = null;
  private cache = new Map<string, AIClassificationResult>();
  private usageStats = {
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    fallbackCount: 0,
    cacheHits: 0,
    lastLatencyMs: 0,
    lastError: null as string | null,
    lastErrorCategory: 'NONE' as AIErrorCategory,
  };

  constructor() {
    if (env.GEMINI_API_KEY && env.GEMINI_API_KEY !== 'your_gemini_api_key_here') {
      this.genAI = new GoogleGenerativeAI(env.GEMINI_API_KEY);
    }
  }

  public getStatus() {
    return {
      geminiConfigured: this.genAI !== null,
      model: env.GEMINI_MODEL,
      timeoutMs: env.AI_TIMEOUT_MS,
      maxRetries: env.AI_MAX_RETRIES,
      usage: this.usageStats,
    };
  }

  private buildManualFallback(
    errorCategory: AIErrorCategory,
    reason: string,
    latencyMs: number
  ): AIClassificationResult {
    this.usageStats.fallbackCount += 1;
    this.usageStats.lastErrorCategory = errorCategory;
    return {
      provider: 'MANUAL_FALLBACK',
      modelName: env.GEMINI_MODEL,
      wasteDomain: 'UNKNOWN',
      ewasteCategory: null,
      predictedCategory: 'UNKNOWN',
      detectedObjectName: 'Unclassified item',
      suggestedTitle: 'Waste Batch',
      resinCode: null,
      resinCodeVisible: false,
      objectCount: 1,
      certaintyLabel: 'PROVISIONAL',
      recyclability: 'MEDIUM',
      confidenceScore: null,
      alternativeCategories: ['PET', 'HDPE', 'PP'],
      detectedObjects: [],
      multiObjectBreakdown: [],
      potentialRecycledProducts: ['Recycled plastic flakes or pellets (after sorting)'],
      estimatedWeightRange: null,
      qualityAssessment: {
        condition: 'Requires physical inspection',
        visibleDirt: false,
        foodContamination: false,
        mixedMaterials: false,
        damagedPlastic: false,
        labelsAndCaps: false,
        physicalInspectionRequired: true,
      },
      contaminationIndicators: [],
      mixedMaterialIndicators: [],
      imageQualityAssessment: 'ACCEPTABLE',
      recyclingRecommendations:
        'Automated classification could not complete. Please inspect the resin identification code (1-7) or select the electronic waste category manually.',
      dataPrivacyReminder: null,
      specialHandlingRequired: false,
      suggestedFacilityCategory: 'PLASTIC_RECYCLING_FACTORY',
      manualVerificationReq: true,
      isNonPlastic: false,
      isMixedPlastic: false,
      latencyMs,
      cached: false,
      errorCategory,
      advisoryNotice: `Manual classification required (${errorCategory}: ${reason}). Visual AI is advisory only.`,
      serviceAvailable: false,
    };
  }

  public async classifyImage(
    buffer: Buffer,
    mimeType: string
  ): Promise<AIClassificationResult> {
    const start = Date.now();
    this.usageStats.totalRequests += 1;

    const imageHash = sha256(buffer);
    const cached = this.cache.get(imageHash);
    if (cached) {
      this.usageStats.cacheHits += 1;
      return { ...cached, cached: true, latencyMs: Date.now() - start };
    }

    if (!this.genAI) {
      return this.buildManualFallback('NOT_CONFIGURED', 'GEMINI_API_KEY not configured', Date.now() - start);
    }

    let activeModelName = env.GEMINI_MODEL;
    let lastErr: Error = new Error('Unknown AI error');
    let lastErrorCategory: AIErrorCategory = 'SERVICE_UNAVAILABLE';

    for (let attempt = 0; attempt <= env.AI_MAX_RETRIES; attempt++) {
      try {
        const model = this.genAI.getGenerativeModel({
          model: activeModelName,
          generationConfig: {
            responseMimeType: 'application/json',
          },
        });

        const resultPromise = model.generateContent([
          SYSTEM_PROMPT,
          {
            inlineData: {
              data: buffer.toString('base64'),
              mimeType,
            },
          },
        ]);

        const response = await Promise.race([
          resultPromise,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('AI request timed out')), env.AI_TIMEOUT_MS)
          ),
        ]);

        const text = response.response.text().trim();
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
          throw new Error('AI response did not contain valid JSON');
        }

        const parsed = JSON.parse(jsonMatch[0]);
        const category: AICategory = VALID_CATEGORIES.includes(parsed.predictedCategory)
          ? parsed.predictedCategory
          : 'UNKNOWN';

        const confidence =
          typeof parsed.confidenceScore === 'number' &&
          parsed.confidenceScore >= 0 &&
          parsed.confidenceScore <= 1
            ? Number(parsed.confidenceScore.toFixed(4))
            : null;

        const lowConfidence = confidence !== null && confidence < 0.65;
        const quality = ['GOOD', 'ACCEPTABLE', 'POOR'].includes(parsed.imageQualityAssessment)
          ? parsed.imageQualityAssessment
          : 'ACCEPTABLE';

        const detectedObjects = Array.isArray(parsed.detectedObjects)
          ? parsed.detectedObjects.slice(0, 8)
          : [];

        const suggestedTitle =
          typeof parsed.suggestedTitle === 'string' && parsed.suggestedTitle.trim()
            ? parsed.suggestedTitle.trim().slice(0, 120)
            : detectedObjects[0]
              ? `${detectedObjects[0]} (${category})`
              : `${category} Plastic Batch`;

        const latencyMs = Date.now() - start;
        this.usageStats.successfulRequests += 1;
        this.usageStats.lastLatencyMs = latencyMs;
        this.usageStats.lastError = null;
        this.usageStats.lastErrorCategory = 'NONE';

        const wasteDomain: WasteDomain = [
          'PLASTIC',
          'ELECTRONIC',
          'BATTERY',
          'MIXED',
          'NON_SUPPORTED',
          'UNKNOWN',
        ].includes(parsed.wasteDomain)
          ? parsed.wasteDomain
          : category === 'NON_PLASTIC'
            ? 'NON_SUPPORTED'
            : category === 'UNKNOWN'
              ? 'UNKNOWN'
              : 'PLASTIC';

        const ewasteCategory: EWasteCategory | null =
          typeof parsed.ewasteCategory === 'string' &&
          VALID_EWASTE_CATEGORIES.includes(parsed.ewasteCategory as EWasteCategory)
            ? (parsed.ewasteCategory as EWasteCategory)
            : wasteDomain === 'BATTERY'
              ? 'BATTERY'
              : null;

        const isStorageDevice = ['MOBILE_PHONE', 'LAPTOP', 'DESKTOP_COMPUTER'].includes(
          ewasteCategory || ''
        );
        const specialHandlingRequired =
          Boolean(parsed.specialHandlingRequired) ||
          wasteDomain === 'BATTERY' ||
          wasteDomain === 'ELECTRONIC' ||
          ['BATTERY', 'MONITOR', 'TELEVISION', 'CIRCUIT_BOARD'].includes(ewasteCategory || '');

        const suggestedFacilityCategory =
          typeof parsed.suggestedFacilityCategory === 'string' && parsed.suggestedFacilityCategory
            ? parsed.suggestedFacilityCategory
            : wasteDomain === 'BATTERY'
              ? 'BATTERY_COLLECTION_CENTER'
              : wasteDomain === 'ELECTRONIC'
                ? 'EWASTE_RECYCLING_CENTER'
                : 'PLASTIC_RECYCLING_FACTORY';

        const result: AIClassificationResult = {
          provider: 'GEMINI_VISION',
          modelName: activeModelName,
          wasteDomain,
          ewasteCategory,
          predictedCategory: category,
          detectedObjectName:
            typeof parsed.detectedObjectName === 'string' && parsed.detectedObjectName.trim()
              ? parsed.detectedObjectName.trim()
              : detectedObjects[0] || 'Plastic item',
          suggestedTitle,
          resinCode:
            typeof parsed.resinCode === 'number' && parsed.resinCode >= 1 && parsed.resinCode <= 7
              ? parsed.resinCode
              : null,
          resinCodeVisible: Boolean(parsed.resinCodeVisible),
          objectCount:
            typeof parsed.objectCount === 'number' && parsed.objectCount >= 1
              ? Math.round(parsed.objectCount)
              : Math.max(1, detectedObjects.length),
          certaintyLabel: ['HIGH', 'MEDIUM', 'LOW', 'PROVISIONAL'].includes(parsed.certaintyLabel)
            ? parsed.certaintyLabel
            : parsed.resinCodeVisible
              ? 'MEDIUM'
              : 'PROVISIONAL',
          recyclability: ['HIGH', 'MEDIUM', 'LOW'].includes(parsed.recyclability)
            ? parsed.recyclability
            : ['PET', 'HDPE', 'PP'].includes(category)
              ? 'HIGH'
              : 'MEDIUM',
          confidenceScore: confidence,
          alternativeCategories: Array.isArray(parsed.alternativeCategories)
            ? parsed.alternativeCategories.slice(0, 4)
            : [],
          detectedObjects,
          multiObjectBreakdown: Array.isArray(parsed.multiObjectBreakdown)
            ? parsed.multiObjectBreakdown.slice(0, 8)
            : [],
          potentialRecycledProducts: Array.isArray(parsed.potentialRecycledProducts)
            ? parsed.potentialRecycledProducts.slice(0, 5)
            : ['Recycled plastic flakes', 'Molded utility containers'],
          estimatedWeightRange:
            parsed.estimatedWeightRangeKg &&
            typeof parsed.estimatedWeightRangeKg.minKg === 'number' &&
            typeof parsed.estimatedWeightRangeKg.maxKg === 'number'
              ? {
                  minKg: Number(parsed.estimatedWeightRangeKg.minKg.toFixed(3)),
                  maxKg: Number(parsed.estimatedWeightRangeKg.maxKg.toFixed(3)),
                  disclaimer: 'Unverified visual estimate only; collector scale weight is final.',
                }
              : null,
          qualityAssessment: {
            condition: parsed.qualityAssessment?.condition || 'Standard dry plastic',
            visibleDirt: Boolean(parsed.qualityAssessment?.visibleDirt),
            foodContamination: Boolean(parsed.qualityAssessment?.foodContamination),
            mixedMaterials: Boolean(parsed.qualityAssessment?.mixedMaterials),
            damagedPlastic: Boolean(parsed.qualityAssessment?.damagedPlastic),
            labelsAndCaps: Boolean(parsed.qualityAssessment?.labelsAndCaps),
            physicalInspectionRequired: true,
          },
          contaminationIndicators: Array.isArray(parsed.contaminationIndicators)
            ? parsed.contaminationIndicators.slice(0, 6)
            : [],
          mixedMaterialIndicators: Array.isArray(parsed.mixedMaterialIndicators)
            ? parsed.mixedMaterialIndicators.slice(0, 6)
            : [],
          imageQualityAssessment: quality,
          recyclingRecommendations:
            typeof parsed.recyclingRecommendations === 'string'
              ? parsed.recyclingRecommendations
              : wasteDomain === 'ELECTRONIC' || wasteDomain === 'BATTERY'
                ? 'Keep electronics dry and do not dismantle batteries at home. Hand over to an authorized e-waste recycler.'
                : 'Rinse and dry plastic items before collection.',
          dataPrivacyReminder:
            typeof parsed.dataPrivacyReminder === 'string' && parsed.dataPrivacyReminder
              ? parsed.dataPrivacyReminder
              : isStorageDevice
                ? 'Back up and factory-reset your device to wipe personal data before handover.'
                : null,
          specialHandlingRequired,
          suggestedFacilityCategory,
          manualVerificationReq:
            Boolean(parsed.manualVerificationReq) ||
            lowConfidence ||
            quality === 'POOR' ||
            category === 'UNKNOWN' ||
            Boolean(parsed.isNonPlastic) ||
            Boolean(parsed.isMixedPlastic),
          isNonPlastic: Boolean(parsed.isNonPlastic) || category === 'NON_PLASTIC',
          isMixedPlastic: Boolean(parsed.isMixedPlastic) || category === 'MIXED_PLASTIC',
          latencyMs,
          cached: false,
          errorCategory: 'NONE',
          advisoryNotice:
            'AI classification is advisory only. Photographs cannot guarantee exact polymer composition; verify visible resin codes and physical sorting.',
          serviceAvailable: true,
        };

        this.cache.set(imageHash, result);
        if (this.cache.size > 200) {
          const firstKey = this.cache.keys().next().value;
          if (firstKey) this.cache.delete(firstKey);
        }

        return result;
      } catch (err) {
        lastErr = err as Error;
        const categorized = categorizeGeminiError(lastErr);
        lastErrorCategory = categorized.category;

        // If configured model is 404 unsupported, try gemini-3.8-flash once before failing
        if (categorized.category === 'UNSUPPORTED_MODEL' && activeModelName !== 'gemini-3.8-flash') {
          activeModelName = 'gemini-3.8-flash';
          continue;
        }
        if (!categorized.retryable) {
          break;
        }
      }
    }

    this.usageStats.failedRequests += 1;
    this.usageStats.lastError = lastErr.message;
    this.usageStats.lastLatencyMs = Date.now() - start;
    return this.buildManualFallback(lastErrorCategory, lastErr.message, Date.now() - start);
  }

  public async chatAssistant(params: {
    message: string;
    language: 'en' | 'te' | 'hi';
    userId: string;
  }): Promise<{ reply: string; language: string; provider: string }> {
    const [recentBatches, wallet, centers] = await Promise.all([
      prisma.wasteBatch.findMany({
        where: { contributorId: params.userId, deletedAt: null },
        take: 3,
        orderBy: { createdAt: 'desc' },
        select: { batchNumber: true, status: true, estimatedWeightKg: true },
      }),
      prisma.rewardWallet.findUnique({
        where: { userId: params.userId },
        select: { balancePoints: true },
      }),
      prisma.recyclingCenter.findMany({
        where: { isApproved: true, isOperational: true, deletedAt: null },
        take: 5,
        select: { centerName: true, city: true, supportedPlastics: true },
      }),
    ]);

    const langLabel =
      params.language === 'te' ? 'Telugu' : params.language === 'hi' ? 'Hindi' : 'English';

    if (this.genAI) {
      try {
        const model = this.genAI.getGenerativeModel({ model: env.GEMINI_MODEL });
        const contextPrompt = `You are EcoTrace AI Assistant. Respond in ${langLabel}.
Help the user with plastic resin codes (1-7), segregation, rewards, tracking, and recycling centers.
Never invent data or reveal private info of other users.
User's authorized context:
- Reward Balance: ${wallet?.balancePoints ?? 0} points
- Recent Batches: ${JSON.stringify(recentBatches)}
- Active Recycling Centers: ${JSON.stringify(centers)}

User question: ${params.message}`;

        const res = await model.generateContent(contextPrompt);
        return {
          reply: res.response.text(),
          language: params.language,
          provider: 'GEMINI_VISION',
        };
      } catch {
        // Fall through to deterministic multilingual guide
      }
    }

    const fallbackReplies: Record<'en' | 'te' | 'hi', string> = {
      en: `EcoTrace AI Assistant: You currently have ${wallet?.balancePoints ?? 0} reward points and ${recentBatches.length} recent batch(es). For best recycling results, rinse plastics, check resin codes (1 PET, 2 HDPE, 5 PP are widely recycled), and keep PVC (3) separate.`,
      te: `EcoTrace AI సహాయకుడు: మీ వద్ద ప్రస్తుతం ${wallet?.balancePoints ?? 0} రివార్డ్ పాయింట్లు ఉన్నాయి. ప్లాస్టిక్‌ను కడిగి, ఆరబెట్టి, రెసిన్ కోడ్ (1 PET, 2 HDPE, 5 PP) ప్రకారం వేరు చేయండి.`,
      hi: `EcoTrace AI सहायक: आपके खाते में वर्तमान में ${wallet?.balancePoints ?? 0} रिवॉर्ड पॉइंट्स हैं। कृपया प्लास्टिक को धोकर सुखाएं और रेज़िन कोड (1 PET, 2 HDPE, 5 PP) के अनुसार अलग करें।`,
    };

    return {
      reply: fallbackReplies[params.language],
      language: params.language,
      provider: 'DETERMINISTIC_GUIDE',
    };
  }
}

export const aiService = new AIClassificationService();
