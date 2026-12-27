import { Router } from 'express';
import argon2 from 'argon2';
import { z } from 'zod';
import { ComplaintStatus, NotificationType } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { requireAuth, requirePermission, requireRole } from '../middleware/auth.js';
import {
  adminAssignSchema,
  adminStatusUpdateSchema,
  aiCorrectionSchema,
  createUserSchema,
  legacyImportSchema,
  remarkSchema,
  updateUserSchema,
} from '../utils/validation.js';
import {
  canTransitionStatus,
  getRequiredPermissionForTransition,
} from '../services/workflow.js';
import {
  publicComplaintSelect,
  serializePublicComplaint,
} from '../services/complaintSerializer.js';
import { writeAuditLog } from '../services/auditService.js';
import { generateTrackingCode } from '../services/trackingCode.js';
import { resolveWardByCoordinates } from '../services/locationService.js';
import { HttpError } from '../utils/httpError.js';

export const adminRouter = Router();

// All admin routes strictly require authenticated staff
adminRouter.use(requireAuth, requireRole('admin', 'officer', 'moderator'));

const STATUS_NOTIF_META: Record<
  ComplaintStatus,
  { en: string; kn: string; type: NotificationType }
> = {
  submitted: { en: 'Complaint Received', kn: 'ದೂರು ಸ್ವೀಕರಿಸಲಾಗಿದೆ', type: 'submission' },
  under_review: { en: 'Complaint Under Review', kn: 'ದೂರು ಪರಿಶೀಲನೆಯಲ್ಲಿದೆ', type: 'verification' },
  approved: { en: 'Complaint Approved', kn: 'ದೂರನ್ನು ಅನುಮೋದಿಸಲಾಗಿದೆ', type: 'approved' },
  assigned: { en: 'Assigned to Department', kn: 'ಇಲಾಖೆಗೆ ನಿಯೋಜಿಸಲಾಗಿದೆ', type: 'assignment' },
  in_progress: { en: 'Work Commenced', kn: 'ಕಾಮಗಾರಿ ಆರಂಭವಾಗಿದೆ', type: 'in_progress' },
  resolved: { en: 'Issue Successfully Resolved!', kn: 'ಸಮಸ್ಯೆ ಪರಿಹರಿಸಲಾಗಿದೆ!', type: 'resolution' },
  rejected: { en: 'Complaint Rejected', kn: 'ದೂರು ತಿರಸ್ಕರಿಸಲಾಗಿದೆ', type: 'info_request' },
};

async function findComplaint(idOrCode: string) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrCode);
  return prisma.complaint.findFirst({
    where: {
      deletedAt: null,
      ...(isUuid ? { id: idOrCode } : { trackingCode: idOrCode }),
    },
  });
}

function assertOfficerScope(
  user: Express.Request['user'],
  complaintDepartmentId: number | null
): boolean {
  if (!user) return false;
  if (user.role === 'admin' || user.role === 'moderator') return true;
  if (user.role === 'officer') {
    return user.departmentId !== null && complaintDepartmentId === user.departmentId;
  }
  return false;
}

// Staff complaint list (officers see their own department)
adminRouter.get('/complaints', async (req, res, next) => {
  try {
    const user = req.user!;
    const rows = await prisma.complaint.findMany({
      where: {
        deletedAt: null,
        ...(user.role === 'officer' && user.departmentId
          ? { departmentId: user.departmentId }
          : {}),
      },
      select: publicComplaintSelect,
      orderBy: { submittedAt: 'desc' },
    });
    res.json({ items: rows.map((r) => serializePublicComplaint(r)) });
  } catch (err) {
    next(err);
  }
});

// Strict workflow transition endpoint:
// Submitted -> Under Review -> Approved -> Assigned -> In Progress -> Resolved (+ Rejected)
adminRouter.patch('/complaints/:idOrCode/status', async (req, res, next) => {
  try {
    const parsed = adminStatusUpdateSchema.parse(req.body);
    const user = req.user!;
    const existing = await findComplaint(String(req.params.idOrCode));
    if (!existing) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }

    if (!assertOfficerScope(user, existing.departmentId)) {
      res.status(403).json({ error: 'Officers can only manage complaints within their assigned department.' });
      return;
    }

    const requiredPerm = getRequiredPermissionForTransition(parsed.status);
    if (!user.permissions.includes(requiredPerm)) {
      res.status(403).json({ error: `Missing permission "${requiredPerm}" for status "${parsed.status}".` });
      return;
    }

    const check = canTransitionStatus(existing.status, parsed.status, user.role === 'admin');
    if (!check.allowed) {
      res.status(400).json({ error: check.reason });
      return;
    }

    if (parsed.status === 'rejected' && !parsed.rejectionReason?.trim()) {
      res.status(400).json({ error: 'An official rejection reason is required when rejecting a complaint.' });
      return;
    }

    // Only users with complaint:assign may change department or assigned officer
    const wantsAssignmentChange =
      (parsed.departmentId !== undefined && parsed.departmentId !== existing.departmentId) ||
      Boolean(parsed.departmentName) ||
      (parsed.assignedOfficerId !== undefined && parsed.assignedOfficerId !== existing.assignedOfficerId);

    let deptId = existing.departmentId;
    if (wantsAssignmentChange) {
      if (!user.permissions.includes('complaint:assign')) {
        // Allow no-op departmentName matching current dept (e.g. from UI modal) without escalating
        let requestedDeptId = parsed.departmentId ?? existing.departmentId;
        if (parsed.departmentName) {
          const requestedDept = await prisma.department.findUnique({ where: { nameEn: parsed.departmentName } });
          requestedDeptId = requestedDept?.id ?? null;
        }
        if (
          requestedDeptId !== existing.departmentId ||
          (parsed.assignedOfficerId !== undefined && parsed.assignedOfficerId !== existing.assignedOfficerId)
        ) {
          res.status(403).json({ error: 'Missing required permission: complaint:assign' });
          return;
        }
      } else {
        if (parsed.departmentId !== undefined) deptId = parsed.departmentId;
        if (parsed.departmentName) {
          const dept = await prisma.department.findUnique({ where: { nameEn: parsed.departmentName } });
          if (!dept) {
            res.status(400).json({ error: 'Invalid department name.' });
            return;
          }
          deptId = dept.id;
        }
      }
    }

    const now = new Date();
    await prisma.$transaction(async (tx) => {
      await tx.complaint.update({
        where: { id: existing.id },
        data: {
          status: parsed.status,
          departmentId: deptId,
          assignedOfficerId:
            parsed.assignedOfficerId !== undefined ? parsed.assignedOfficerId : existing.assignedOfficerId,
          departmentOfficer: parsed.departmentOfficer || existing.departmentOfficer,
          rejectionReason: parsed.status === 'rejected' ? parsed.rejectionReason!.trim() : existing.rejectionReason,
          approvedAt: parsed.status === 'approved' ? now : existing.approvedAt,
          resolvedAt: parsed.status === 'resolved' ? now : existing.resolvedAt,
        },
      });

      if (existing.status !== parsed.status) {
        await tx.complaintStatusHistory.create({
          data: {
            complaintId: existing.id,
            fromStatus: existing.status,
            toStatus: parsed.status,
            changedByUserId: user.id,
            reason: parsed.rejectionReason?.trim() || parsed.remark?.trim() || null,
          },
        });
      }

      if (parsed.remark?.trim()) {
        await tx.complaintRemark.create({
          data: {
            complaintId: existing.id,
            authorUserId: user.id,
            body: parsed.remark.trim(),
            isPublic: true,
          },
        });
      }

      if (parsed.resolutionProofMediaId) {
        const attached = await tx.complaintMedia.updateMany({
          where: {
            id: parsed.resolutionProofMediaId,
            complaintId: null,
            uploadedByUserId: user.id,
            mediaType: 'resolution_proof',
          },
          data: { complaintId: existing.id },
        });
        if (attached.count === 0) {
          throw new HttpError(400, 'Invalid or already attached resolution proof image.');
        }
      } else if (parsed.resolutionProofUrl) {
        await tx.complaintMedia.create({
          data: {
            complaintId: existing.id,
            mediaType: 'resolution_proof',
            externalUrl: parsed.resolutionProofUrl,
            mimeType: 'image/jpeg',
            uploadedByUserId: user.id,
            isPublic: true,
          },
        });
      }

      if (existing.reporterUserId) {
        const meta = STATUS_NOTIF_META[parsed.status];
        await tx.notification.create({
          data: {
            complaintId: existing.id,
            recipientUserId: existing.reporterUserId,
            type: meta.type,
            titleEn: meta.en,
            titleKn: meta.kn,
            messageEn: `Status for complaint #${existing.trackingCode} changed to "${parsed.status.replace('_', ' ').toUpperCase()}".${parsed.remark ? ` Remark: "${parsed.remark}"` : ''}${parsed.rejectionReason ? ` Reason: "${parsed.rejectionReason}"` : ''}`,
            messageKn: `ದೂರು #${existing.trackingCode} ರ ಸ್ಥಿತಿಯು ಬದಲಾಗಿದೆ.`,
          },
        });
      }
    });

    await writeAuditLog({
      actorUserId: user.id,
      action: parsed.status === 'approved' ? 'COMPLAINT_APPROVED' : `STATUS_${parsed.status.toUpperCase()}`,
      entityType: 'complaint',
      entityId: existing.trackingCode,
      oldValue: { status: existing.status, departmentId: existing.departmentId },
      newValue: { status: parsed.status, departmentId: deptId, remark: parsed.remark || null },
      ipAddress: req.ip,
    });

    const updated = await prisma.complaint.findUniqueOrThrow({
      where: { id: existing.id },
      select: publicComplaintSelect,
    });
    res.json({ complaint: serializePublicComplaint(updated) });
  } catch (err) {
    next(err);
  }
});

// Dedicated department assignment endpoint — strictly requires `approved` status
adminRouter.patch(
  '/complaints/:idOrCode/assign',
  requirePermission('complaint:assign'),
  async (req, res, next) => {
    try {
      const parsed = adminAssignSchema.parse(req.body);
      const user = req.user!;
      const existing = await findComplaint(String(req.params.idOrCode));
      if (!existing) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }

      const check = canTransitionStatus(existing.status, 'assigned', user.role === 'admin');
      if (!check.allowed) {
        res.status(400).json({ error: check.reason });
        return;
      }

      let deptId = parsed.departmentId ?? existing.departmentId;
      if (parsed.departmentName) {
        const dept = await prisma.department.findUnique({ where: { nameEn: parsed.departmentName } });
        if (!dept) {
          res.status(400).json({ error: 'Invalid department name.' });
          return;
        }
        deptId = dept.id;
      }

      await prisma.$transaction([
        prisma.complaint.update({
          where: { id: existing.id },
          data: {
            status: 'assigned',
            departmentId: deptId,
            assignedOfficerId: parsed.assignedOfficerId ?? null,
            departmentOfficer: parsed.departmentOfficer || existing.departmentOfficer,
          },
        }),
        prisma.complaintStatusHistory.create({
          data: {
            complaintId: existing.id,
            fromStatus: existing.status,
            toStatus: 'assigned',
            changedByUserId: user.id,
            reason: parsed.remark || 'Assigned to municipal department.',
          },
        }),
        ...(parsed.remark
          ? [
              prisma.complaintRemark.create({
                data: { complaintId: existing.id, authorUserId: user.id, body: parsed.remark, isPublic: true },
              }),
            ]
          : []),
      ]);

      await writeAuditLog({
        actorUserId: user.id,
        action: 'COMPLAINT_ASSIGNED',
        entityType: 'complaint',
        entityId: existing.trackingCode,
        oldValue: { status: existing.status, departmentId: existing.departmentId },
        newValue: { status: 'assigned', departmentId: deptId, officer: parsed.departmentOfficer || null },
        ipAddress: req.ip,
      });

      const updated = await prisma.complaint.findUniqueOrThrow({
        where: { id: existing.id },
        select: publicComplaintSelect,
      });
      res.json({ complaint: serializePublicComplaint(updated) });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.post('/complaints/:idOrCode/remarks', async (req, res, next) => {
  try {
    const parsed = remarkSchema.parse(req.body);
    const user = req.user!;
    const existing = await findComplaint(String(req.params.idOrCode));
    if (!existing) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    if (!assertOfficerScope(user, existing.departmentId)) {
      res.status(403).json({ error: 'Not authorized for this department.' });
      return;
    }

    const remark = await prisma.complaintRemark.create({
      data: {
        complaintId: existing.id,
        authorUserId: user.id,
        body: parsed.body,
        isPublic: parsed.isPublic,
      },
    });
    res.status(201).json({ remark });
  } catch (err) {
    next(err);
  }
});

// STRICTLY PROTECTED & AUDITED private citizen contact view
adminRouter.get(
  '/complaints/:idOrCode/contact',
  requirePermission('pii:view'),
  async (req, res, next) => {
    try {
      const user = req.user!;
      const existing = await findComplaint(String(req.params.idOrCode));
      if (!existing) {
        res.status(404).json({ error: 'Complaint not found.' });
        return;
      }
      if (!assertOfficerScope(user, existing.departmentId)) {
        res.status(403).json({ error: 'Not authorized to view contact details for this department.' });
        return;
      }

      const contact = await prisma.complaintContact.findUnique({
        where: { complaintId: existing.id },
        select: {
          citizenName: true,
          citizenPhone: true,
          citizenEmail: true,
          consentGiven: true,
          createdAt: true,
        },
      });

      await writeAuditLog({
        actorUserId: user.id,
        action: 'PII_VIEWED',
        entityType: 'complaint_contact',
        entityId: existing.trackingCode,
        ipAddress: req.ip,
      });

      res.json({
        trackingCode: existing.trackingCode,
        contact: contact || { citizenName: null, citizenPhone: null, citizenEmail: null },
      });
    } catch (err) {
      next(err);
    }
  }
);

const uuidParamSchema = z.string().uuid();

// Record human correction to an AI prediction (builds dataset for future MuRIL / SigLIP fine-tuning)
adminRouter.patch(
  '/ai-predictions/:id/correct',
  requirePermission('ai:correct'),
  async (req, res, next) => {
    try {
      const idCheck = uuidParamSchema.safeParse(String(req.params.id));
      if (!idCheck.success) {
        res.status(400).json({ error: 'Invalid AI prediction identifier.' });
        return;
      }
      const parsed = aiCorrectionSchema.parse(req.body);
      const user = req.user!;
      const existing = await prisma.aiPrediction.findUnique({
        where: { id: idCheck.data },
        include: { complaint: { select: { departmentId: true } } },
      });
      if (!existing) {
        res.status(404).json({ error: 'AI prediction record not found.' });
        return;
      }

      if (existing.complaint && !assertOfficerScope(user, existing.complaint.departmentId)) {
        res.status(403).json({ error: 'Officers can only correct AI predictions for their assigned department.' });
        return;
      }

      const updated = await prisma.aiPrediction.update({
        where: { id: existing.id },
        data: {
          isOverridden: true,
          correctedLabel: parsed.correctedLabel,
          correctedByUserId: user.id,
          correctedAt: new Date(),
        },
      });

      await writeAuditLog({
        actorUserId: user.id,
        action: 'AI_PREDICTION_CORRECTED',
        entityType: 'ai_prediction',
        entityId: existing.id,
        oldValue: { predictedLabel: existing.predictedLabel },
        newValue: { correctedLabel: parsed.correctedLabel },
        ipAddress: req.ip,
      });

      res.json({ prediction: updated });
    } catch (err) {
      next(err);
    }
  }
);

adminRouter.get('/audit-logs', requirePermission('audit:read'), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));

    const [total, items] = await Promise.all([
      prisma.auditLog.count(),
      prisma.auditLog.findMany({
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          actor: { select: { email: true, fullName: true, role: { select: { name: true } } } },
        },
      }),
    ]);

    res.json({ items, total, page, limit });
  } catch (err) {
    next(err);
  }
});

// Safe one-time migration helper for legacy browser localStorage complaints
adminRouter.post('/import-legacy', requireRole('admin'), async (req, res, next) => {
  try {
    const parsed = legacyImportSchema.parse(req.body);
    let imported = 0;
    let skipped = 0;

    for (const item of parsed.complaints) {
      if (item.id) {
        const exists = await prisma.complaint.findUnique({ where: { trackingCode: item.id } });
        if (exists) {
          skipped++;
          continue;
        }
      }

      const category = await prisma.category.findUnique({ where: { id: item.categoryId } });
      if (!category) {
        skipped++;
        continue;
      }
      const ward = await resolveWardByCoordinates(item.location.lat, item.location.lng);
      let deptId = category.defaultDepartmentId;
      if (item.assignedDepartment) {
        const dept = await prisma.department.findUnique({ where: { nameEn: item.assignedDepartment } });
        if (dept) deptId = dept.id;
      }

      await prisma.$transaction(async (tx) => {
        const trackingCode = item.id || (await generateTrackingCode(tx));
        await tx.complaint.create({
          data: {
            trackingCode,
            title: item.title,
            description: item.description,
            categoryId: item.categoryId,
            departmentId: deptId,
            departmentOfficer: item.departmentOfficer || null,
            wardId: ward.id,
            wardLabel: item.location.ward || ward.wardLabel,
            zone: item.location.zone || ward.zone,
            address: item.location.address,
            lat: item.location.lat,
            lng: item.location.lng,
            status: item.status,
            priority: item.priority,
            rejectionReason: item.rejectionReason || null,
            upvoteCount: item.upvotes,
            feedbackRating: item.feedbackRating ?? null,
            feedbackComment: item.feedbackComment ?? null,
            submittedAt: item.submittedAt ? new Date(item.submittedAt) : new Date(),
            updatedAt: item.updatedAt ? new Date(item.updatedAt) : new Date(),
            resolvedAt: item.resolvedAt ? new Date(item.resolvedAt) : null,
            approvedAt: ['approved', 'assigned', 'in_progress', 'resolved'].includes(item.status)
              ? new Date(item.updatedAt || item.submittedAt || Date.now())
              : null,
            contact: {
              create: {
                citizenName: item.citizenName || null,
                citizenPhone: item.citizenPhone || null,
                citizenEmail: item.citizenEmail || null,
                consentGiven: true,
              },
            },
            ...(item.photoUrl && /^https?:\/\//i.test(item.photoUrl)
              ? {
                  media: {
                    create: {
                      mediaType: 'evidence',
                      externalUrl: item.photoUrl,
                      mimeType: 'image/jpeg',
                      isPublic: true,
                    },
                  },
                }
              : {}),
            ...(item.officialRemarks?.length
              ? {
                  remarks: {
                    create: item.officialRemarks.map((body) => ({ body, isPublic: true })),
                  },
                }
              : {}),
            statusHistory: {
              create: {
                fromStatus: null,
                toStatus: item.status,
                changedByUserId: req.user!.id,
                reason: 'Migrated from legacy browser localStorage.',
              },
            },
          },
        });
      });
      imported++;
    }

    await writeAuditLog({
      actorUserId: req.user!.id,
      action: 'LEGACY_COMPLAINTS_IMPORTED',
      entityType: 'complaint',
      entityId: 'batch',
      newValue: { imported, skipped },
      ipAddress: req.ip,
    });

    res.json({ imported, skipped });
  } catch (err) {
    next(err);
  }
});

// Staff user management (Admin only)
adminRouter.get('/users', requirePermission('user:manage'), async (_req, res, next) => {
  try {
    const users = await prisma.user.findMany({
      select: {
        id: true,
        email: true,
        fullName: true,
        isActive: true,
        lastLoginAt: true,
        createdAt: true,
        role: { select: { name: true } },
        officerProfile: {
          select: {
            designation: true,
            department: { select: { id: true, nameEn: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ items: users });
  } catch (err) {
    next(err);
  }
});

adminRouter.post('/users', requirePermission('user:manage'), async (req, res, next) => {
  try {
    const parsed = createUserSchema.parse(req.body);
    const role = await prisma.role.findUnique({ where: { name: parsed.role } });
    if (!role) {
      res.status(400).json({ error: 'Invalid role.' });
      return;
    }
    if (parsed.role === 'officer') {
      if (!parsed.departmentId) {
        res.status(400).json({ error: 'Officers must be assigned to a department.' });
        return;
      }
      const dept = await prisma.department.findUnique({ where: { id: parsed.departmentId } });
      if (!dept) {
        res.status(400).json({ error: 'Invalid department ID.' });
        return;
      }
    }

    const passwordHash = await argon2.hash(parsed.password, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const user = await prisma.user.create({
      data: {
        email: parsed.email,
        fullName: parsed.fullName,
        passwordHash,
        roleId: role.id,
        ...(parsed.role === 'officer' && parsed.departmentId
          ? {
              officerProfile: {
                create: {
                  departmentId: parsed.departmentId,
                  designation: parsed.designation || 'Municipal Engineer',
                },
              },
            }
          : {}),
      },
      select: { id: true, email: true, fullName: true, isActive: true, role: { select: { name: true } } },
    });

    await writeAuditLog({
      actorUserId: req.user!.id,
      action: 'STAFF_USER_CREATED',
      entityType: 'user',
      entityId: user.id,
      newValue: { email: user.email, role: user.role.name },
      ipAddress: req.ip,
    });

    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch('/users/:id', requirePermission('user:manage'), async (req, res, next) => {
  try {
    const idCheck = uuidParamSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid user identifier.' });
      return;
    }
    const parsed = updateUserSchema.parse(req.body);
    const targetId = idCheck.data;

    if (parsed.isActive === false && targetId === req.user!.id) {
      res.status(400).json({ error: 'You cannot deactivate your own active administrator account.' });
      return;
    }

    if (parsed.departmentId !== undefined) {
      const dept = await prisma.department.findUnique({ where: { id: parsed.departmentId } });
      if (!dept) {
        res.status(400).json({ error: 'Invalid department ID.' });
        return;
      }
    }

    const user = await prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({
        where: { id: targetId },
        data: {
          ...(parsed.isActive !== undefined ? { isActive: parsed.isActive } : {}),
          ...(parsed.fullName ? { fullName: parsed.fullName } : {}),
        },
        select: { id: true, email: true, fullName: true, isActive: true, role: { select: { name: true } } },
      });

      if (parsed.isActive === false) {
        await tx.session.updateMany({
          where: { userId: targetId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      if (parsed.departmentId !== undefined && updated.role.name === 'officer') {
        await tx.officerProfile.upsert({
          where: { userId: targetId },
          update: { departmentId: parsed.departmentId },
          create: { userId: targetId, departmentId: parsed.departmentId, designation: 'Municipal Engineer' },
        });
      }

      return updated;
    });

    await writeAuditLog({
      actorUserId: req.user!.id,
      action: 'STAFF_USER_UPDATED',
      entityType: 'user',
      entityId: user.id,
      newValue: parsed as Record<string, unknown>,
      ipAddress: req.ip,
    });

    res.json({ user });
  } catch (err) {
    next(err);
  }
});
