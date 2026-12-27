import { ComplaintStatus } from '@prisma/client';

/**
 * Strictly enforced civic complaint workflow:
 * Submitted -> Under Review -> Approved -> Assigned -> In Progress -> Resolved
 * Rejected is a valid separate terminal status reachable before resolution.
 * Direct assignment before Approved is strictly blocked.
 */
export const ALLOWED_TRANSITIONS: Record<ComplaintStatus, ComplaintStatus[]> = {
  submitted: ['under_review', 'rejected'],
  under_review: ['approved', 'rejected'],
  approved: ['assigned', 'rejected'],
  assigned: ['in_progress', 'rejected'],
  in_progress: ['resolved', 'rejected'],
  resolved: [],
  rejected: [],
};

export function getAllowedNextStatuses(current: ComplaintStatus, canReopen = false): ComplaintStatus[] {
  if (current === 'resolved' && canReopen) {
    return ['under_review'];
  }
  return ALLOWED_TRANSITIONS[current] || [];
}

export function canTransitionStatus(
  from: ComplaintStatus,
  to: ComplaintStatus,
  isAdmin = false
): { allowed: boolean; reason?: string } {
  if (from === to) {
    return { allowed: true };
  }

  // Only admins may explicitly reopen a resolved complaint for re-review
  if (from === 'resolved' && to === 'under_review' && isAdmin) {
    return { allowed: true };
  }

  if (to === 'assigned' && from !== 'approved') {
    return {
      allowed: false,
      reason: `Complaints must be in "approved" status before assignment (current status: "${from}"). Required flow: Submitted -> Under Review -> Approved -> Assigned.`,
    };
  }

  const allowed = ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
  if (!allowed) {
    const validOptions = ALLOWED_TRANSITIONS[from] || [];
    return {
      allowed: false,
      reason:
        validOptions.length > 0
          ? `Cannot transition from "${from}" to "${to}". Allowed next statuses: ${validOptions.join(', ')}.`
          : `Status "${from}" is final and cannot transition to "${to}".`,
    };
  }

  return { allowed: true };
}

export function getRequiredPermissionForTransition(to: ComplaintStatus): string {
  switch (to) {
    case 'under_review':
      return 'complaint:review';
    case 'approved':
      return 'complaint:approve';
    case 'assigned':
      return 'complaint:assign';
    case 'in_progress':
    case 'resolved':
      return 'complaint:progress';
    case 'rejected':
      return 'complaint:reject';
    default:
      return 'complaint:review';
  }
}
