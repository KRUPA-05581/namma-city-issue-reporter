import { Router } from 'express';
import { ComplaintStatus, NotificationType, Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { env } from '../config/env.js';
import { generateSessionToken, hashIp, safeCompare, sha256 } from '../utils/crypto.js';
import { HttpError } from '../utils/httpError.js';
import {
  createComplaintSchema,
  editComplaintSchema,
  feedbackSchema,
} from '../utils/validation.js';
import { complaintSubmitLimiter, upvoteLimiter } from '../middleware/rateLimit.js';
import { requireAuth } from '../middleware/auth.js';
import { generateTrackingCode } from '../services/trackingCode.js';
import { writeAuditLog } from '../services/auditService.js';
import { resolveWardByCoordinates } from '../services/locationService.js';
import {
  calculateRuleBasedPriority,
  detectTextLanguage,
} from '../services/priorityService.js';
import {
  publicComplaintSelect,
  serializePublicComplaint,
} from '../services/complaintSerializer.js';
import { callAiEmbed } from '../services/aiClient.js';

export const complaintsRouter = Router();

async function getUpvotedSet(req: { user?: { id: string }; ip?: string; get: (h: string) => string | undefined }, complaintIds: string[]) {
  if (complaintIds.length === 0) return new Set<string>();
  const voterHash = req.user
    ? null
    : hashIp(`${req.ip || 'anon'}:${req.get('user-agent') || ''}`, env.VOTER_SALT);

  const upvotes = await prisma.complaintUpvote.findMany({
    where: req.user
      ? { userId: req.user.id, complaintId: { in: complaintIds } }
      : voterHash
      ? { voterTokenHash: voterHash, complaintId: { in: complaintIds } }
      : { complaintId: { in: [] } },
    select: { complaintId: true },
  });
  return new Set(upvotes.map((u) => u.complaintId));
}

async function resolveComplaintByParam(idOrCode: string) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCode);
  return prisma.complaint.findFirst({
    where: {
      deletedAt: null,
      ...(isUuid ? { id: idOrCode } : { trackingCode: idOrCode }),
    },
    select: publicComplaintSelect,
  });
}

// Public complaint listing — STRICTLY excludes PII (ComplaintContact)
complaintsRouter.get('/', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status : 'all';
    const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
    const wardId = req.query.wardId ? Number(req.query.wardId) : null;
    const sort = req.query.sort === 'upvotes' ? 'upvotes' : 'newest';
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

    const where: Prisma.ComplaintWhereInput = {
      deletedAt: null,
      ...(status !== 'all' && Object.values(ComplaintStatus).includes(status as ComplaintStatus)
        ? { status: status as ComplaintStatus }
        : {}),
      ...(categoryId && Number.isInteger(categoryId) ? { categoryId } : {}),
      ...(wardId && Number.isInteger(wardId) ? { wardId } : {}),
      ...(q
        ? {
            OR: [
              { title: { contains: q, mode: 'insensitive' } },
              { description: { contains: q, mode: 'insensitive' } },
              { address: { contains: q, mode: 'insensitive' } },
              { wardLabel: { contains: q, mode: 'insensitive' } },
              { trackingCode: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [total, rows] = await Promise.all([
      prisma.complaint.count({ where }),
      prisma.complaint.findMany({
        where,
        select: publicComplaintSelect,
        orderBy: sort === 'upvotes' ? [{ upvoteCount: 'desc' }, { submittedAt: 'desc' }] : { submittedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const upvotedIds = await getUpvotedSet(req, rows.map((r) => r.id));
    res.json({
      items: rows.map((r) => serializePublicComplaint(r, upvotedIds)),
      total,
      page,
      limit,
    });
  } catch (err) {
    next(err);
  }
});

complaintsRouter.get('/:idOrCode', async (req, res, next) => {
  try {
    const row = await resolveComplaintByParam(req.params.idOrCode);
    if (!row) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    const upvotedIds = await getUpvotedSet(req, [row.id]);
    res.json({ complaint: serializePublicComplaint(row, upvotedIds) });
  } catch (err) {
    next(err);
  }
});

// Supports anonymous reporting (optional private phone/email) and optional citizen accounts
complaintsRouter.post('/', complaintSubmitLimiter, async (req, res, next) => {
  try {
    const parsed = createComplaintSchema.parse(req.body);

    const category = await prisma.category.findUnique({ where: { id: parsed.categoryId } });
    if (!category) {
      res.status(400).json({ error: 'Invalid category ID.' });
      return;
    }

    const wardMatch = await resolveWardByCoordinates(parsed.lat, parsed.lng);
    const detectedLang = detectTextLanguage(`${parsed.title} ${parsed.description}`);
    const rulePriority = calculateRuleBasedPriority({
      categoryId: parsed.categoryId,
      title: parsed.title,
      description: parsed.description,
      upvoteCount: 1,
    });

    // Optional best-effort text embedding for future cross-lingual duplicate matching
    const textEmbedding = await callAiEmbed(`${parsed.title}. ${parsed.description}`);

    // Load server-verified AI prediction (never trust client-supplied confidence/spam flags)
    let serverPred: {
      id: string;
      predictedLabel: string;
      confidence: number;
      rawScores: unknown;
    } | null = null;
    if (parsed.aiPredictionId) {
      serverPred = await prisma.aiPrediction.findFirst({
        where: { id: parsed.aiPredictionId, complaintId: null },
        select: { id: true, predictedLabel: true, confidence: true, rawScores: true },
      });
    }
    const predMeta =
      serverPred?.rawScores && typeof serverPred.rawScores === 'object'
        ? (serverPred.rawScores as { isLikelySpam?: boolean; suggestedCategoryId?: number | null })
        : {};

    const ipHash = hashIp(req.ip, env.VOTER_SALT);
    const voterHash = req.user
      ? null
      : hashIp(`${req.ip || 'anon'}:${req.get('user-agent') || ''}`, env.VOTER_SALT);

    // One-time receipt token allowing anonymous submitter to rate their own resolved complaint securely
    const feedbackToken = req.user ? null : generateSessionToken();
    const feedbackTokenHash = feedbackToken ? sha256(feedbackToken) : null;

    const created = await prisma.$transaction(async (tx) => {
      const trackingCode = await generateTrackingCode(tx);

      const complaint = await tx.complaint.create({
        data: {
          trackingCode,
          title: parsed.title,
          description: parsed.description,
          detectedLang,
          categoryId: parsed.categoryId,
          departmentId: category.defaultDepartmentId,
          reporterUserId: req.user?.id ?? null,
          wardId: wardMatch.id,
          wardLabel: wardMatch.wardLabel,
          zone: wardMatch.zone,
          address: parsed.address,
          lat: parsed.lat,
          lng: parsed.lng,
          status: 'submitted',
          priority: rulePriority.priority,
          upvoteCount: 1,
          isFlaggedSpam: Boolean(predMeta.isLikelySpam),
          textEmbedding: (textEmbedding ?? undefined) as Prisma.InputJsonValue | undefined,
          aiConfidence: serverPred ? serverPred.confidence : null,
          aiDetectedCat: serverPred ? serverPred.predictedLabel : null,
          aiSeverity: rulePriority.severity,
          aiHazardTags: rulePriority.hazardTags as Prisma.InputJsonValue,
          aiSummary: rulePriority.reasons.join('; '),
          contact: {
            create: {
              citizenName: parsed.citizenName || null,
              citizenPhone: parsed.citizenPhone || null,
              citizenEmail: parsed.citizenEmail || null,
              reporterIpHash: ipHash,
              feedbackTokenHash,
              consentGiven: true,
            },
          },
          statusHistory: {
            create: {
              fromStatus: null,
              toStatus: 'submitted',
              changedByUserId: req.user?.id ?? null,
              reason: 'Complaint submitted via Namma City portal.',
            },
          },
          remarks: {
            create: {
              body: 'Complaint logged digitally via Namma City Citizen Portal. Queued for control-room review.',
              isPublic: true,
            },
          },
          ...(req.user?.id
            ? {
                notifications: {
                  create: {
                    recipientUserId: req.user.id,
                    type: NotificationType.submission,
                    titleEn: 'Complaint Submitted Successfully',
                    titleKn: 'ದೂರನ್ನು ಯಶಸ್ವಿಯಾಗಿ ಸಲ್ಲಿಸಲಾಗಿದೆ',
                    messageEn: `Your complaint #${trackingCode} for "${parsed.title}" has been registered and queued for review.`,
                    messageKn: `ನಿಮ್ಮ ದೂರು #${trackingCode} ಅನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ ಮತ್ತು ಪರಿಶೀಲನೆಗೆ ಕಳುಹಿಸಲಾಗಿದೆ.`,
                  },
                },
              }
            : {}),
        },
        select: { id: true, trackingCode: true },
      });

      // Attach optional uploaded evidence photo (must be unassigned evidence owned by reporter or anonymous upload)
      if (parsed.mediaId) {
        const attached = await tx.complaintMedia.updateMany({
          where: {
            id: parsed.mediaId,
            complaintId: null,
            mediaType: 'evidence',
            OR: [
              { uploadedByUserId: null },
              ...(req.user ? [{ uploadedByUserId: req.user.id }] : []),
            ],
          },
          data: { complaintId: complaint.id },
        });
        if (attached.count === 0) {
          throw new HttpError(400, 'Invalid or already attached evidence image.');
        }
      }

      // Record reporter's initial upvote
      await tx.complaintUpvote.create({
        data: {
          complaintId: complaint.id,
          userId: req.user?.id ?? null,
          voterTokenHash: voterHash,
        },
      });

      // Link server-stored AI prediction & record whether citizen overrode the category
      if (serverPred) {
        const overridden =
          typeof predMeta.suggestedCategoryId === 'number' &&
          predMeta.suggestedCategoryId !== parsed.categoryId;
        await tx.aiPrediction.update({
          where: { id: serverPred.id },
          data: {
            complaintId: complaint.id,
            mediaId: parsed.mediaId ?? null,
            isOverridden: overridden,
            correctedLabel: overridden ? category.nameEn : null,
            correctedAt: overridden ? new Date() : null,
          },
        });
      }

      return complaint;
    });

    const full = await prisma.complaint.findUniqueOrThrow({
      where: { id: created.id },
      select: publicComplaintSelect,
    });
    const upvotedIds = new Set([created.id]);

    res.status(201).json({
      complaint: serializePublicComplaint(full, upvotedIds),
      feedbackToken,
      wardMatchType: wardMatch.matchType,
      priorityExplanation: rulePriority.reasons,
    });
  } catch (err) {
    next(err);
  }
});

// Edit own complaint only while still `submitted` (or by admin)
complaintsRouter.patch('/:idOrCode', requireAuth, async (req, res, next) => {
  try {
    const parsed = editComplaintSchema.parse(req.body);
    const existing = await resolveComplaintByParam(String(req.params.idOrCode));
    if (!existing) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const raw = await prisma.complaint.findUniqueOrThrow({
      where: { id: existing.id },
      select: { reporterUserId: true, status: true },
    });

    const isAdmin = req.user!.role === 'admin';
    const isOwner = raw.reporterUserId === req.user!.id;
    if (!isAdmin && (!isOwner || raw.status !== 'submitted')) {
      res.status(403).json({ error: 'Only the reporter (while submitted) or an admin can edit this complaint.' });
      return;
    }

    const updated = await prisma.complaint.update({
      where: { id: existing.id },
      data: {
        ...(parsed.title ? { title: parsed.title } : {}),
        ...(parsed.description ? { description: parsed.description } : {}),
        ...(parsed.address ? { address: parsed.address } : {}),
      },
      select: publicComplaintSelect,
    });
    res.json({ complaint: serializePublicComplaint(updated) });
  } catch (err) {
    next(err);
  }
});

complaintsRouter.delete('/:idOrCode', requireAuth, async (req, res, next) => {
  try {
    const existing = await resolveComplaintByParam(String(req.params.idOrCode));
    if (!existing) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    const raw = await prisma.complaint.findUniqueOrThrow({
      where: { id: existing.id },
      select: { reporterUserId: true, status: true },
    });
    const isAdmin = req.user!.role === 'admin';
    const isOwner = raw.reporterUserId === req.user!.id;
    if (!isAdmin && (!isOwner || raw.status !== 'submitted')) {
      res.status(403).json({ error: 'Not authorized to delete this complaint.' });
      return;
    }

    await prisma.complaint.update({
      where: { id: existing.id },
      data: { deletedAt: new Date() },
    });

    await writeAuditLog({
      actorUserId: req.user!.id,
      action: 'COMPLAINT_DELETED',
      entityType: 'complaint',
      entityId: existing.trackingCode,
      ipAddress: req.ip,
    });

    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// Toggle upvote atomically (works for logged-in or anonymous voters)
complaintsRouter.post('/:idOrCode/upvote', upvoteLimiter, async (req, res, next) => {
  try {
    const target = await resolveComplaintByParam(String(req.params.idOrCode));
    if (!target) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    const userId = req.user?.id ?? null;
    const voterTokenHash = userId
      ? null
      : sha256(`${env.VOTER_SALT}:${req.ip || 'anon'}:${req.get('user-agent') || ''}`);

    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.complaintUpvote.findFirst({
        where: userId
          ? { complaintId: target.id, userId }
          : { complaintId: target.id, voterTokenHash: voterTokenHash! },
      });

      if (existing) {
        await tx.complaintUpvote.delete({ where: { id: existing.id } });
        const updated = await tx.complaint.update({
          where: { id: target.id },
          data: { upvoteCount: { decrement: 1 } },
          select: { upvoteCount: true },
        });
        const clamped = Math.max(0, updated.upvoteCount);
        if (updated.upvoteCount < 0) {
          await tx.complaint.update({ where: { id: target.id }, data: { upvoteCount: 0 } });
        }
        return { upvoteCount: clamped, upvotedByMe: false };
      }

      await tx.complaintUpvote.create({
        data: { complaintId: target.id, userId, voterTokenHash },
      });
      const updated = await tx.complaint.update({
        where: { id: target.id },
        data: { upvoteCount: { increment: 1 } },
        select: { upvoteCount: true },
      });
      return { upvoteCount: updated.upvoteCount, upvotedByMe: true };
    });

    res.json({ id: target.trackingCode, ...result });
  } catch (err) {
    next(err);
  }
});

// Citizen satisfaction rating — reporter-only, one-time, resolved complaints only
complaintsRouter.post('/:idOrCode/feedback', async (req, res, next) => {
  try {
    const parsed = feedbackSchema.parse(req.body);
    const target = await resolveComplaintByParam(String(req.params.idOrCode));
    if (!target) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    if (target.status !== 'resolved') {
      res.status(400).json({ error: 'Feedback can only be submitted after the complaint is resolved.' });
      return;
    }

    const raw = await prisma.complaint.findUniqueOrThrow({
      where: { id: target.id },
      select: {
        reporterUserId: true,
        feedbackRating: true,
        contact: { select: { feedbackTokenHash: true } },
      },
    });

    if (raw.feedbackRating !== null) {
      res.status(409).json({ error: 'Feedback has already been submitted for this complaint.' });
      return;
    }

    if (raw.reporterUserId) {
      if (!req.user || req.user.id !== raw.reporterUserId) {
        res.status(403).json({ error: 'Only the original reporter can submit feedback for this complaint.' });
        return;
      }
    } else {
      const storedHash = raw.contact?.feedbackTokenHash;
      const providedToken = parsed.feedbackToken?.trim() || '';
      if (!storedHash || !providedToken || !safeCompare(sha256(providedToken), storedHash)) {
        res.status(403).json({ error: 'Valid reporter feedback token is required for anonymous submissions.' });
        return;
      }
    }

    const updated = await prisma.complaint.update({
      where: { id: target.id },
      data: {
        feedbackRating: parsed.rating,
        feedbackComment: parsed.comment || null,
      },
      select: publicComplaintSelect,
    });

    res.json({ complaint: serializePublicComplaint(updated) });
  } catch (err) {
    next(err);
  }
});
