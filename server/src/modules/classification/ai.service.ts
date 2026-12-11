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

  private readonly RESIN_GUIDE: Record<number, Record<'en' | 'te' | 'hi', string>> = {
  1: {
    en: 'Resin Code 1 — PET (Polyethylene Terephthalate): Commonly used for water and beverage bottles. Highly recyclable (20 pts/kg). Rinse, empty, and flatten before collection.',
    te: 'రెసిన్ కోడ్ 1 — PET (పాలిఎథిలీన్ టెరెఫ్తాలేట్): నీటి సీసాలు మరియు పానీయ బాటిళ్లలో ఉపయోగిస్తారు. సులభంగా రీసైకిల్ అవుతుంది (20 పాయింట్లు/కిలో). కడిగి, ఆరబెట్టి ఇవ్వండి.',
    hi: 'रेज़िन कोड 1 — PET (पॉलीइथिलीन टेरेफ्थालेट): पानी और पेय की बोतलों में उपयोग होता है। यह आसानी से रीसायकल होता है (20 अंक/किग्रा)। धोकर और सुखाकर दें।',
  },
  2: {
    en: 'Resin Code 2 — HDPE (High-Density Polyethylene): Used for milk jugs, shampoo, and detergent bottles. High recyclability (25 pts/kg). Rinse and keep caps separate if different polymer.',
    te: 'రెసిన్ కోడ్ 2 — HDPE (హై-డెన్సిటీ పాలిఎథిలీన్): పాల డబ్బాలు, షాంపూ మరియు డిటర్జెంట్ బాటిళ్లలో ఉపయోగిస్తారు. అధిక రీసైకిల్ విలువ (25 పాయింట్లు/కిలో).',
    hi: 'रेज़िन कोड 2 — HDPE (हाई-डेंसिटी पॉलीइथिलीन): दूध के डिब्बे, शैम्पू और डिटर्जेंट की बोतलों में उपयोग होता है। उच्च रीसाइक्लिंग मूल्य (25 अंक/किग्रा)।',
  },
  3: {
    en: 'Resin Code 3 — PVC (Polyvinyl Chloride): Used in pipes, cable insulation, and blister packs. Limited recycling (10 pts/kg). Keep strictly separate from PET and HDPE.',
    te: 'రెసిన్ కోడ్ 3 — PVC (పాలివినైల్ క్లోరైడ్): పైపులు మరియు కేబుల్ ఇన్సులేషన్‌లో ఉపయోగిస్తారు (10 పాయింట్లు/కిలో). PET మరియు HDPE నుండి విడిగా ఉంచండి.',
    hi: 'रेज़िन कोड 3 — PVC (पॉलीविनाइल क्लोराइड): पाइप और केबल इंसुलेशन में उपयोग होता है (10 अंक/किग्रा)। इसे PET और HDPE से अलग रखें।',
  },
  4: {
    en: 'Resin Code 4 — LDPE (Low-Density Polyethylene): Used for carry bags, shrink wraps, and squeezable films. Recyclable at specialized film centers (15 pts/kg). Keep clean, dry, and free of food residue.',
    te: 'రెసిన్ కోడ్ 4 — LDPE (లో-డెన్సిటీ పాలిఎథిలీన్): ప్లాస్టిక్ సంచులు, ర్యాప్‌లు మరియు ఫిల్మ్‌లలో ఉపయోగిస్తారు. ప్రత్యేక రీసైక్లింగ్ కేంద్రాలలో రీసైకిల్ అవుతుంది (15 పాయింట్లు/కిలో). శుభ్రంగా, పొడిగా ఉంచండి.',
    hi: 'रेज़िन कोड 4 — LDPE (लो-डेंसिटी पॉलीइथिलीन): प्लास्टिक बैग, रैप और फिल्म में उपयोग होता है। विशेष केंद्रों पर रीसायकल होता है (15 अंक/किग्रा)। साफ और सूखा रखें।',
  },
  5: {
    en: 'Resin Code 5 — PP (Polypropylene): Used for food tubs, yogurt cups, and bottle caps. Widely recycled (20 pts/kg). Wash off oil or food stains before pickup.',
    te: 'రెసిన్ కోడ్ 5 — PP (పాలిప్రొపైలీన్): ఆహార డబ్బాలు, పెరుగు కప్పులు మరియు బాటిల్ మూతలలో ఉపయోగిస్తారు (20 పాయింట్లు/కిలో). నూనె, ఆహార అవశేషాలను కడిగి ఇవ్వండి.',
    hi: 'रेज़िन कोड 5 — PP (पॉलीप्रोपाइलीन): फूड कंटेनर, दही कप और बोतल के ढक्कन में उपयोग होता है (20 अंक/किग्रा)। तेल या भोजन के दाग धोकर दें।',
  },
  6: {
    en: 'Resin Code 6 — PS (Polystyrene): Used for foam cups, takeaway boxes, and packaging foam (10 pts/kg). Keep dry and unbroken where possible; check EcoMap for accepting centers.',
    te: 'రెసిన్ కోడ్ 6 — PS (పాలిస్టైరీన్): ఫోమ్ కప్పులు, పార్శిల్ బాక్సులు మరియు ప్యాకేజింగ్ ఫోమ్‌లో ఉంటుంది (10 పాయింట్లు/కిలో). పొడిగా ఉంచి EcoMap లో స్వీకరించే కేంద్రాలను చూడండి.',
    hi: 'रेज़िन कोड 6 — PS (पॉलीस्टायरीन): फोम कप, टेकअवे बॉक्स और पैकेजिंग फोम में उपयोग होता है (10 अंक/किग्रा)। सूखा रखें और EcoMap पर स्वीकार करने वाले केंद्र देखें।',
  },
  7: {
    en: 'Resin Code 7 — OTHER (Mixed / Multi-layer Plastics): Includes polycarbonate, nylon, and multi-layer sachets (10 pts/kg). Physical inspection at a Material Recovery Facility is required.',
    te: 'రెసిన్ కోడ్ 7 — OTHER (ఇతర / మిశ్రమ ప్లాస్టిక్‌లు): మల్టీ-లేయర్ ప్యాకెట్లు మరియు పాలీకార్బోనేట్ వస్తువులు (10 పాయింట్లు/కిలో). కేంద్రంలో భౌతిక పరిశీలన అవసరం.',
    hi: 'रेज़िन कोड 7 — OTHER (अन्य / मिश्रित प्लास्टिक): मल्टी-लेयर पैकेट और पॉलीकार्बोनेट शामिल हैं (10 अंक/किग्रा)। रीसाइक्लिंग केंद्र पर भौतिक जांच आवश्यक है।',
  },
  };

  private matchResinCodeQuery(rawMessage: string): number | null {
  const norm = rawMessage.trim().toLowerCase().replace(/\s+/g, ' ');
  const directNum = norm.match(/^(?:code|resin|కోడ్|రెసిన్|कोड|रेज़िन)?\s*#?\s*([1-7])$/);
  if (directNum) return Number(directNum[1]);

  if (/\b(code|resin)\s*1\b/.test(norm) || /\bpet\b/.test(norm)) return 1;
  if (/\b(code|resin)\s*2\b/.test(norm) || /\bhdpe\b/.test(norm)) return 2;
  if (/\b(code|resin)\s*3\b/.test(norm) || /\bpvc\b/.test(norm)) return 3;
  if (/\b(code|resin)\s*4\b/.test(norm) || /\bldpe\b/.test(norm) || norm.includes('ఎల్డిపిఇ') || norm.includes('एलडीपीई')) return 4;
  if (/\b(code|resin)\s*5\b/.test(norm) || /\bpp\b/.test(norm) || norm.includes('polypropylene')) return 5;
  if (/\b(code|resin)\s*6\b/.test(norm) || /\bps\b/.test(norm) || norm.includes('polystyrene')) return 6;
  if (/\b(code|resin)\s*7\b/.test(norm)) return 7;
  return null;
}

  private isPersonalizedQuery(rawMessage: string): boolean {
  const norm = rawMessage.trim().toLowerCase();
  return /\b(my batch|my batches|my reward|my rewards|my points|wallet|my pickup|my pickups|my vehicle|track my)\b/.test(
    norm
  ) || norm.includes('నా బ్యాచ్') || norm.includes('నా రివార్డ్') || norm.includes('मेरा बैच') || norm.includes('मेरे अंक');
}

  public async chatAssistant(params: {
    message: string;
    language: 'en' | 'te' | 'hi';
    userId?: string;
  }): Promise<{ reply: string; language: string; provider: string; requiresAuth?: boolean }> {
    const lang: 'en' | 'te' | 'hi' = ['en', 'te', 'hi'].includes(params.language)
      ? params.language
      : 'en';

    // 1. Direct resin code (1-7) recognition without unnecessary Gemini or auth calls
    const resinCode = this.matchResinCodeQuery(params.message);
    if (resinCode !== null && this.RESIN_GUIDE[resinCode]) {
      return {
        reply: this.RESIN_GUIDE[resinCode][lang],
        language: lang,
        provider: 'RESIN_KNOWLEDGE_BASE',
      };
    }

    // 2. Personalized account queries require authentication
    if (this.isPersonalizedQuery(params.message) && !params.userId) {
      const authPrompts: Record<'en' | 'te' | 'hi', string> = {
        en: 'Please sign in to view your personal waste batches, pickup status, and EcoRewards wallet balance.',
        te: 'మీ వ్యక్తిగత వేస్ట్ బ్యాచ్‌లు, పికప్ స్థితి మరియు EcoRewards వాలెట్ బ్యాలెన్స్ చూడటానికి దయచేసి సైన్ ఇన్ చేయండి.',
        hi: 'अपने व्यक्तिगत वेस्ट बैच, पिकअप स्थिति और EcoRewards वॉलेट बैलेंस देखने के लिए कृपया साइन इन करें।',
      };
      return {
        reply: authPrompts[lang],
        language: lang,
        provider: 'AUTH_REQUIRED',
        requiresAuth: true,
      };
    }

    const [recentBatches, wallet, centers] = await Promise.all([
      params.userId
        ? prisma.wasteBatch.findMany({
            where: { contributorId: params.userId, deletedAt: null },
            take: 3,
            orderBy: { createdAt: 'desc' },
            select: { batchNumber: true, status: true, estimatedWeightKg: true },
          })
        : Promise.resolve([]),
      params.userId
        ? prisma.rewardWallet.findUnique({
            where: { userId: params.userId },
            select: { balancePoints: true },
          })
        : Promise.resolve(null),
      prisma.recyclingCenter.findMany({
        where: { isApproved: true, isOperational: true, deletedAt: null },
        take: 5,
        select: { centerName: true, city: true, supportedPlastics: true },
      }),
    ]);

    const langLabel =
      lang === 'te' ? 'Telugu (తెలుగు script)' : lang === 'hi' ? 'Hindi (हिंदी Devanagari script)' : 'English';

    if (this.genAI) {
      try {
        const model = this.genAI.getGenerativeModel({ model: env.GEMINI_MODEL });
        const contextPrompt = `You are EcoTrace AI Assistant.
STRICT REQUIREMENT: Respond ONLY in ${langLabel}. Do NOT reply in English if Telugu or Hindi is requested.
Help the user with plastic resin codes (1-7), electronic waste, segregation, rewards, tracking, and recycling centers.
Never invent data or reveal private info of other users.
${
  params.userId
    ? `Authenticated user context:\n- Reward Balance: ${wallet?.balancePoints ?? 0} points\n- Recent Batches: ${JSON.stringify(recentBatches)}`
    : 'User is browsing publicly (not signed in). Answer general questions helpfully.'
}
- Active Recycling Centers: ${JSON.stringify(centers)}

User question: ${params.message}`;

        const res = await model.generateContent(contextPrompt);
        const text = res.response.text()?.trim();
        if (text) {
          return {
            reply: text,
            language: lang,
            provider: 'GEMINI_VISION',
          };
        }
      } catch {
        // Fall through to deterministic multilingual guide
      }
    }

    const fallbackReplies: Record<'en' | 'te' | 'hi', string> = {
      en: params.userId
        ? `EcoTrace AI Assistant: You currently have ${wallet?.balancePoints ?? 0} reward points and ${recentBatches.length} recent batch(es). Ask about resin codes 1-7 (PET, HDPE, PVC, LDPE, PP, PS, OTHER) or e-waste segregation.`
        : 'EcoTrace AI Assistant: Ask me about plastic resin codes 1-7 (e.g., "Code 4" or "LDPE"), e-waste handling, EcoMap recycling centers, or how EcoRewards works.',
      te: params.userId
        ? `EcoTrace AI సహాయకుడు: మీ వద్ద ప్రస్తుతం ${wallet?.balancePoints ?? 0} రివార్డ్ పాయింట్లు మరియు ${recentBatches.length} బ్యాచ్‌లు ఉన్నాయి. రెసిన్ కోడ్‌లు 1-7 లేదా ఇ-వేస్ట్ గురించి అడగండి.`
        : 'EcoTrace AI సహాయకుడు: ప్లాస్టిక్ రెసిన్ కోడ్‌లు 1-7 (ఉదా: "కోడ్ 4" లేదా "LDPE"), ఇ-వేస్ట్ నిర్వహణ, మరియు EcoMap రీసైక్లింగ్ కేంద్రాల గురించి అడగండి.',
      hi: params.userId
        ? `EcoTrace AI सहायक: आपके खाते में ${wallet?.balancePoints ?? 0} रिवॉर्ड पॉइंट्स और ${recentBatches.length} हालिया बैच हैं। आप रेज़िन कोड 1-7 या ई-वेस्ट के बारे में पूछ सकते हैं।`
        : 'EcoTrace AI सहायक: मुझसे प्लास्टिक रेज़िन कोड 1-7 (जैसे "कोड 4" या "LDPE"), ई-वेस्ट हैंडलिंग और EcoMap रीसाइक्लिंग केंद्रों के बारे में पूछें।',
    };

    return {
      reply: fallbackReplies[lang],
      language: lang,
      provider: 'DETERMINISTIC_GUIDE',
    };
  }
}

export const aiService = new AIClassificationService();
