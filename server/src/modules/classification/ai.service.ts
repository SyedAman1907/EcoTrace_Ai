import { GoogleGenerativeAI } from '@google/generative-ai';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';

export interface AIClassificationResult {
  provider: 'GEMINI_VISION' | 'MANUAL_FALLBACK';
  modelName: string;
  predictedCategory: 'PET' | 'HDPE' | 'PVC' | 'LDPE' | 'PP' | 'PS' | 'OTHER' | 'NON_PLASTIC';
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
  advisoryNotice: string;
  serviceAvailable: boolean;
}

const VALID_CATEGORIES = ['PET', 'HDPE', 'PVC', 'LDPE', 'PP', 'PS', 'OTHER', 'NON_PLASTIC'] as const;

const SYSTEM_PROMPT = `You are an AI visual waste triage assistant for EcoTrace AI.
Analyze the provided image of waste items.
IMPORTANT RULES:
- Photographs alone cannot reliably determine exact polymer chemistry. Treat your output as advisory only.
- Prioritize any visible resin identification codes (1-7) or recognizable packaging cues.
- Do NOT fabricate confidence scores; only provide a numeric confidence (0.0 to 1.0) if you have a clear visual basis, otherwise set confidenceScore to null.
- Detect non-plastic items, mixed materials, food/liquid contamination, and poor image quality.

Return ONLY valid JSON with this exact schema:
{
  "predictedCategory": "PET" | "HDPE" | "PVC" | "LDPE" | "PP" | "PS" | "OTHER" | "NON_PLASTIC",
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

class AIClassificationService {
  private genAI: GoogleGenerativeAI | null = null;
  private usageStats = {
    totalRequests: 0,
    successfulRequests: 0,
    failedRequests: 0,
    fallbackCount: 0,
    lastError: null as string | null,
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

  private buildManualFallback(reason: string, latencyMs: number): AIClassificationResult {
    this.usageStats.fallbackCount += 1;
    return {
      provider: 'MANUAL_FALLBACK',
      modelName: 'none',
      predictedCategory: 'OTHER',
      confidenceScore: null,
      alternativeCategories: ['PET', 'HDPE', 'PP'],
      detectedObjects: [],
      contaminationIndicators: [],
      mixedMaterialIndicators: [],
      imageQualityAssessment: 'ACCEPTABLE',
      recyclingRecommendations:
        'AI classification is currently unavailable. Please inspect the resin identification code (1-7) on the item and select the category manually.',
      manualVerificationReq: true,
      isNonPlastic: false,
      isMixedPlastic: false,
      latencyMs,
      advisoryNotice: `Manual classification required (${reason}). Visual AI is advisory only.`,
      serviceAvailable: false,
    };
  }

  public async classifyImage(
    buffer: Buffer,
    mimeType: string
  ): Promise<AIClassificationResult> {
    const start = Date.now();
    this.usageStats.totalRequests += 1;

    if (!this.genAI) {
      return this.buildManualFallback('GEMINI_API_KEY not configured', Date.now() - start);
    }

    const model = this.genAI.getGenerativeModel({ model: env.GEMINI_MODEL });
    let lastErr: Error | null = null;

    for (let attempt = 0; attempt <= env.AI_MAX_RETRIES; attempt++) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);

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
        clearTimeout(timeout);

        const text = response.response.text().trim();
        const jsonMatch = text.match(/\{[\s\S]*\}/);
        if (!jsonMatch) {
          throw new Error('AI response did not contain valid JSON');
        }

        const parsed = JSON.parse(jsonMatch[0]);
        const category = VALID_CATEGORIES.includes(parsed.predictedCategory)
          ? parsed.predictedCategory
          : 'OTHER';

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

        this.usageStats.successfulRequests += 1;
        this.usageStats.lastError = null;

        return {
          provider: 'GEMINI_VISION',
          modelName: env.GEMINI_MODEL,
          predictedCategory: category,
          confidenceScore: confidence,
          alternativeCategories: Array.isArray(parsed.alternativeCategories)
            ? parsed.alternativeCategories.slice(0, 4)
            : [],
          detectedObjects: Array.isArray(parsed.detectedObjects)
            ? parsed.detectedObjects.slice(0, 8)
            : [],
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
            Boolean(parsed.isNonPlastic) ||
            Boolean(parsed.isMixedPlastic),
          isNonPlastic: Boolean(parsed.isNonPlastic) || category === 'NON_PLASTIC',
          isMixedPlastic: Boolean(parsed.isMixedPlastic),
          latencyMs: Date.now() - start,
          advisoryNotice:
            'AI classification is advisory only. Photographs cannot guarantee polymer composition; verify resin codes and physical sorting.',
          serviceAvailable: true,
        };
      } catch (err) {
        lastErr = err as Error;
      }
    }

    this.usageStats.failedRequests += 1;
    this.usageStats.lastError = lastErr?.message || 'Unknown AI error';
    return this.buildManualFallback(this.usageStats.lastError, Date.now() - start);
  }

  public async chatAssistant(params: {
    message: string;
    language: 'en' | 'te' | 'hi';
    userId: string;
  }): Promise<{ reply: string; language: string; provider: string }> {
    // Retrieve only authorized platform context for this user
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
      en: `EcoTrace AI Assistant: You currently have ${wallet?.balancePoints ?? 0} reward points and ${recentBatches.length} recent batch(es). For best recycling results, rinse plastics, check resin codes (1 PET, 2 HDPE, 5 PP are widely recycled), and keep PVC (3) separate. Active centers: ${centers.map((c) => `${c.centerName} (${c.city})`).join(', ') || 'Check the Recycling Center Map'}.`,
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
