import fs from 'node:fs/promises';
import { env } from '../config/env.js';

export interface AiAnalyzeResponse {
  aiStatus: 'ok' | 'lightweight' | 'unavailable';
  mode: string;
  modelName: string;
  modelVersion: string;
  suggestedCategoryId: number | null;
  predictedLabel: string | null;
  confidence: number | null;
  confidenceBand: 'high' | 'low' | 'none';
  isLikelySpam: boolean;
  spamReason: string | null;
  isBlurry: boolean;
  perceptualHash: string | null;
  textEmbedding: number[] | null;
  rawScores: Record<string, number>;
  latencyMs: number;
  note: string;
}

function buildHeaders(contentType = 'application/json'): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': contentType };
  if (env.AI_INTERNAL_TOKEN) {
    headers['X-Internal-Token'] = env.AI_INTERNAL_TOKEN;
  }
  return headers;
}

export async function callAiAnalyze(params: {
  title: string;
  description: string;
  imagePath?: string;
}): Promise<AiAnalyzeResponse> {
  const start = Date.now();
  try {
    let imageBase64: string | undefined;
    if (params.imagePath) {
      const buf = await fs.readFile(params.imagePath);
      imageBase64 = buf.toString('base64');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), env.AI_TIMEOUT_MS);

    const res = await fetch(`${env.AI_SERVICE_URL}/analyze`, {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify({
        title: params.title,
        description: params.description,
        image_base64: imageBase64,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`AI service HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      mode?: string;
      model_name?: string;
      model_version?: string;
      suggested_category_id?: number | null;
      predicted_label?: string | null;
      confidence?: number | null;
      is_likely_spam?: boolean;
      spam_reason?: string | null;
      is_blurry?: boolean;
      perceptual_hash?: string | null;
      text_embedding?: number[] | null;
      raw_scores?: Record<string, number>;
      note?: string;
    };

    const conf = typeof data.confidence === 'number' ? data.confidence : null;
    const band: 'high' | 'low' | 'none' =
      conf === null ? 'none' : conf >= 0.7 ? 'high' : conf >= 0.4 ? 'low' : 'none';

    return {
      aiStatus: data.mode === 'ml' ? 'ok' : 'lightweight',
      mode: data.mode || 'lightweight',
      modelName: data.model_name || 'unknown',
      modelVersion: data.model_version || '1.0',
      suggestedCategoryId: data.suggested_category_id ?? null,
      predictedLabel: data.predicted_label ?? null,
      confidence: conf,
      confidenceBand: band,
      isLikelySpam: Boolean(data.is_likely_spam),
      spamReason: data.spam_reason ?? null,
      isBlurry: Boolean(data.is_blurry),
      perceptualHash: data.perceptual_hash ?? null,
      textEmbedding: Array.isArray(data.text_embedding) ? data.text_embedding : null,
      rawScores: data.raw_scores || {},
      latencyMs: Date.now() - start,
      note: data.note || '',
    };
  } catch {
    return {
      aiStatus: 'unavailable',
      mode: 'unavailable',
      modelName: 'none',
      modelVersion: '0',
      suggestedCategoryId: null,
      predictedLabel: null,
      confidence: null,
      confidenceBand: 'none',
      isLikelySpam: false,
      spamReason: null,
      isBlurry: false,
      perceptualHash: null,
      textEmbedding: null,
      rawScores: {},
      latencyMs: Date.now() - start,
      note: 'AI service is offline. Please choose the category manually.',
    };
  }
}

export async function callAiEmbed(text: string): Promise<number[] | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(env.AI_TIMEOUT_MS, 5000));
    const res = await fetch(`${env.AI_SERVICE_URL}/embed`, {
      method: 'POST',
      headers: buildHeaders(),
      body: JSON.stringify({ text }),
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = (await res.json()) as { embedding?: number[] | null };
    return Array.isArray(data.embedding) ? data.embedding : null;
  } catch {
    return null;
  }
}

export async function checkAiServiceHealth(): Promise<{ reachable: boolean; mode?: string; models?: string[] }> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(`${env.AI_SERVICE_URL}/health`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { reachable: false };
    const data = (await res.json()) as { mode?: string; models_loaded?: string[] };
    return { reachable: true, mode: data.mode, models: data.models_loaded };
  } catch {
    return { reachable: false };
  }
}
