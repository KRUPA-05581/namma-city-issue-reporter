import path from 'node:path';
import fs from 'node:fs';
import { Router } from 'express';
import { prisma } from '../db/prisma.js';
import { env } from '../config/env.js';
import { aiAnalyzeSchema, aiDuplicateSchema } from '../utils/validation.js';
import { aiLimiter } from '../middleware/rateLimit.js';
import { callAiAnalyze, callAiEmbed } from '../services/aiClient.js';
import { findPotentialDuplicates } from '../services/duplicateService.js';
import { calculateRuleBasedPriority, detectTextLanguage } from '../services/priorityService.js';

export const aiRouter = Router();

aiRouter.post('/analyze', aiLimiter, async (req, res, next) => {
  try {
    const parsed = aiAnalyzeSchema.parse(req.body);
    let imagePath: string | undefined;

    if (parsed.mediaId) {
      const media = await prisma.complaintMedia.findUnique({
        where: { id: parsed.mediaId },
        select: { storageKey: true },
      });
      if (media?.storageKey) {
        const uploadDir = path.resolve(env.UPLOAD_DIR);
        const candidate = path.join(uploadDir, path.basename(media.storageKey));
        if (candidate.startsWith(uploadDir) && fs.existsSync(candidate)) {
          imagePath = candidate;
        }
      }
    }

    const ai = await callAiAnalyze({
      title: parsed.title,
      description: parsed.description,
      imagePath,
    });

    // Save computed perceptual hash only on unattached evidence media without an existing hash
    if (parsed.mediaId && ai.perceptualHash) {
      await prisma.complaintMedia.updateMany({
        where: {
          id: parsed.mediaId,
          complaintId: null,
          perceptualHash: null,
          mediaType: 'evidence',
        },
        data: { perceptualHash: ai.perceptualHash },
      });
    }

    // Use neutral category #10 (Other) when classifier returned no confident category
    const effectiveCategoryId = ai.suggestedCategoryId ?? parsed.categoryId ?? 10;
    const category = await prisma.category.findUnique({ where: { id: effectiveCategoryId } });
    const rulePriority = calculateRuleBasedPriority({
      categoryId: effectiveCategoryId,
      title: parsed.title,
      description: parsed.description,
      upvoteCount: 1,
    });

    // Store prediction server-side so complaint submit never trusts client-supplied AI metadata
    let predictionId: string | null = null;
    if (ai.aiStatus !== 'unavailable') {
      const savedPred = await prisma.aiPrediction.create({
        data: {
          mediaId: parsed.mediaId ?? null,
          task: 'triage',
          modelName: ai.modelName,
          modelVersion: ai.modelVersion,
          predictedLabel: ai.predictedLabel ?? category?.nameEn ?? 'Unclassified',
          confidence: ai.confidence ?? 0,
          rawScores: {
            suggestedCategoryId: ai.suggestedCategoryId,
            mode: ai.mode,
            isLikelySpam: ai.isLikelySpam,
            spamReason: ai.spamReason,
            isBlurry: ai.isBlurry,
            scores: ai.rawScores,
          },
          latencyMs: ai.latencyMs,
        },
        select: { id: true },
      });
      predictionId = savedPred.id;
    }

    res.json({
      predictionId,
      aiStatus: ai.aiStatus,
      mode: ai.mode,
      modelName: ai.modelName,
      modelVersion: ai.modelVersion,
      detectedLanguage: detectTextLanguage(`${parsed.title} ${parsed.description}`),
      suggestedCategoryId: ai.suggestedCategoryId,
      predictedLabel: ai.predictedLabel ?? category?.nameEn ?? null,
      confidence: ai.confidence,
      confidenceBand: ai.confidenceBand,
      isLikelySpam: ai.isLikelySpam,
      spamReason: ai.spamReason,
      isBlurry: ai.isBlurry,
      suggestedPriority: rulePriority.priority,
      priorityScore: rulePriority.score,
      severity: rulePriority.severity,
      hazardTags: rulePriority.hazardTags,
      priorityReasons: rulePriority.reasons,
      rawScores: ai.rawScores,
      latencyMs: ai.latencyMs,
      note: ai.note,
    });
  } catch (err) {
    next(err);
  }
});

aiRouter.post('/duplicates', aiLimiter, async (req, res, next) => {
  try {
    const parsed = aiDuplicateSchema.parse(req.body);
    let sha256Hash: string | null = null;
    let perceptualHash: string | null = null;

    if (parsed.mediaId) {
      const media = await prisma.complaintMedia.findUnique({
        where: { id: parsed.mediaId },
        select: { sha256Hash: true, perceptualHash: true },
      });
      sha256Hash = media?.sha256Hash ?? null;
      perceptualHash = media?.perceptualHash ?? null;
    }

    const combinedText = `${parsed.title} ${parsed.description}`.trim();
    const textEmbedding = combinedText ? await callAiEmbed(combinedText) : null;

    const result = await findPotentialDuplicates({
      lat: parsed.lat,
      lng: parsed.lng,
      categoryId: parsed.categoryId,
      title: parsed.title,
      description: parsed.description,
      thresholdMeters: parsed.thresholdMeters,
      textEmbedding,
      sha256Hash,
      perceptualHash,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});
