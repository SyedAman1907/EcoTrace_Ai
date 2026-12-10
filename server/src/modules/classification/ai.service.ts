import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { sha256 } from '../../utils/crypto';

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
  predictedCategory: AICategory;
  suggestedTitle: string;
  resinCode: number | null;
  confidenceScore: number | null;
  alternativeCategories: string[];
  detectedObjects: string[];
  contaminationIndicators: string[];
  mixedMaterialIndicators: string[];
  imageQualityAssessment: 'GOOD' | 'ACCEPTABLE' | 'POOR';
  recyclingRecommendations: string;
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

const SYSTEM_PROMPT = `You are an AI visual waste triage assistant for EcoTrace AI.
Analyze the provided image of waste items.
IMPORTANT RULES:
- Photographs alone cannot reliably determine exact polymer chemistry. Treat your output as advisory only.
- Prioritize any visible resin identification codes (1-7) or recognizable packaging cues.
- If the resin code is not visible, clearly note that the classification is provisional in recyclingRecommendations.
- Do NOT fabricate confidence scores; only provide a numeric confidence (0.0 to 1.0) if you have a clear visual basis, otherwise set confidenceScore to null.
- Detect non-plastic items, mixed plastics, food/liquid contamination, and poor image quality.

Return ONLY valid JSON with this exact schema:
{
  "predictedCategory": "PET" | "HDPE" | "PVC" | "LDPE" | "PP" | "PS" | "OTHER" | "UNKNOWN" | "NON_PLASTIC" | "MIXED_PLASTIC",
  "suggestedTitle": string,
  "resinCode": number | null,
  "confidenceScore": number | null,
  "alternativeCategories": string[],
  "detectedObjects": string[],
  "contaminationIndicators": string[],
  "mixedMaterialIndicators": string[],
  "imageQualityAssessment": "GOOD" | "ACCEPTABLE" | "POOR",
  "recyclingRecommendations": string,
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
      predictedCategory: 'UNKNOWN',
      suggestedTitle: 'Plastic Waste Batch',
      resinCode: null,
      confidenceScore: null,
      alternativeCategories: ['PET', 'HDPE', 'PP'],
      detectedObjects: [],
      contaminationIndicators: [],
      mixedMaterialIndicators: [],
      imageQualityAssessment: 'ACCEPTABLE',
      recyclingRecommendations:
        'Automated classification could not complete. Please inspect the resin identification code (1-7) and select the plastic category manually.',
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

        const result: AIClassificationResult = {
          provider: 'GEMINI_VISION',
          modelName: activeModelName,
          predictedCategory: category,
          suggestedTitle,
          resinCode:
            typeof parsed.resinCode === 'number' && parsed.resinCode >= 1 && parsed.resinCode <= 7
              ? parsed.resinCode
              : null,
          confidenceScore: confidence,
          alternativeCategories: Array.isArray(parsed.alternativeCategories)
            ? parsed.alternativeCategories.slice(0, 4)
            : [],
          detectedObjects,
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
              : 'Rinse and dry plastic items before collection.',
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
