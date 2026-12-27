import { Prisma } from '@prisma/client';

// Public complaint select — STRICTLY excludes ComplaintContact (PII) and internal remarks
export const publicComplaintSelect = {
  id: true,
  trackingCode: true,
  title: true,
  description: true,
  detectedLang: true,
  categoryId: true,
  category: { select: { nameEn: true, nameKn: true, color: true, icon: true } },
  departmentId: true,
  department: { select: { code: true, nameEn: true } },
  departmentOfficer: true,
  wardId: true,
  wardLabel: true,
  zone: true,
  address: true,
  lat: true,
  lng: true,
  status: true,
  priority: true,
  rejectionReason: true,
  upvoteCount: true,
  feedbackRating: true,
  feedbackComment: true,
  isFlaggedSpam: true,
  aiConfidence: true,
  aiDetectedCat: true,
  aiSeverity: true,
  aiHazardTags: true,
  aiSummary: true,
  submittedAt: true,
  updatedAt: true,
  approvedAt: true,
  resolvedAt: true,
  media: {
    where: { isPublic: true },
    orderBy: { createdAt: 'desc' as const },
    select: {
      id: true,
      mediaType: true,
      externalUrl: true,
      storageKey: true,
    },
  },
  remarks: {
    where: { isPublic: true },
    orderBy: { createdAt: 'asc' as const },
    select: { id: true, body: true, isPublic: true, createdAt: true },
  },
  statusHistory: {
    orderBy: { createdAt: 'asc' as const },
    select: { id: true, fromStatus: true, toStatus: true, reason: true, createdAt: true },
  },
  aiPredictions: {
    orderBy: { createdAt: 'desc' as const },
    take: 3,
    select: {
      id: true,
      task: true,
      modelName: true,
      predictedLabel: true,
      confidence: true,
      isOverridden: true,
      correctedLabel: true,
    },
  },
} satisfies Prisma.ComplaintSelect;

export type PublicComplaintRow = Prisma.ComplaintGetPayload<{ select: typeof publicComplaintSelect }>;

export function serializePublicComplaint(row: PublicComplaintRow, upvotedIds?: Set<string>) {
  const evidence = row.media.find((m) => m.mediaType === 'evidence');
  const proof = row.media.find((m) => m.mediaType === 'resolution_proof');

  const resolveMediaUrl = (m?: { id: string; externalUrl: string | null; storageKey: string | null }) => {
    if (!m) return '';
    if (m.storageKey) return `/api/v1/media/${m.id}`;
    return m.externalUrl || '';
  };

  return {
    dbId: row.id,
    id: row.trackingCode,
    title: row.title,
    description: row.description,
    detectedLang: row.detectedLang || undefined,
    categoryId: row.categoryId,
    categoryName: row.category.nameEn,
    photoUrl: resolveMediaUrl(evidence),
    resolutionProofPhoto: proof ? resolveMediaUrl(proof) : undefined,
    location: {
      lat: row.lat,
      lng: row.lng,
      address: row.address,
      ward: row.wardLabel,
      zone: row.zone,
    },
    status: row.status,
    priority: row.priority,
    assignedDepartment: row.department?.nameEn || undefined,
    departmentId: row.departmentId || undefined,
    departmentOfficer: row.departmentOfficer || undefined,
    submittedAt: row.submittedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    approvedAt: row.approvedAt ? row.approvedAt.toISOString() : undefined,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : undefined,
    rejectionReason: row.rejectionReason || undefined,
    officialRemarks: row.remarks.map((r) => r.body),
    remarksDetailed: row.remarks.map((r) => ({
      id: r.id,
      body: r.body,
      isPublic: r.isPublic,
      createdAt: r.createdAt.toISOString(),
    })),
    statusHistory: row.statusHistory.map((h) => ({
      id: h.id,
      fromStatus: h.fromStatus,
      toStatus: h.toStatus,
      reason: h.reason,
      createdAt: h.createdAt.toISOString(),
    })),
    upvotes: row.upvoteCount,
    upvotedByMe: upvotedIds ? upvotedIds.has(row.id) : false,
    isFlaggedSpam: row.isFlaggedSpam,
    feedbackRating: row.feedbackRating ?? undefined,
    feedbackComment: row.feedbackComment ?? undefined,
    aiInsights:
      row.aiConfidence !== null && row.aiDetectedCat
        ? {
            confidence: row.aiConfidence,
            detectedCategory: row.aiDetectedCat,
            detectedSeverity: row.aiSeverity ?? 5,
            hazardTags: Array.isArray(row.aiHazardTags) ? (row.aiHazardTags as string[]) : [],
            summary: row.aiSummary || '',
          }
        : undefined,
    aiPredictions: row.aiPredictions,
  };
}
