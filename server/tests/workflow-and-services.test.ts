import { describe, it, expect } from 'vitest';
import { canTransitionStatus, getRequiredPermissionForTransition } from '../src/services/workflow.js';
import { calculateRuleBasedPriority, detectTextLanguage } from '../src/services/priorityService.js';
import { haversineMeters } from '../src/services/locationService.js';
import { cosineSimilarity } from '../src/services/duplicateService.js';
import { hashIp, safeCompare, sha256 } from '../src/utils/crypto.js';

describe('Strict Approved Complaint Workflow', () => {
  it('enforces Submitted -> Under Review -> Approved -> Assigned -> In Progress -> Resolved', () => {
    expect(canTransitionStatus('submitted', 'under_review').allowed).toBe(true);
    expect(canTransitionStatus('under_review', 'approved').allowed).toBe(true);
    expect(canTransitionStatus('approved', 'assigned').allowed).toBe(true);
    expect(canTransitionStatus('assigned', 'in_progress').allowed).toBe(true);
    expect(canTransitionStatus('in_progress', 'resolved').allowed).toBe(true);
  });

  it('strictly blocks direct assignment before approval', () => {
    const fromSubmitted = canTransitionStatus('submitted', 'assigned');
    expect(fromSubmitted.allowed).toBe(false);
    expect(fromSubmitted.reason).toContain('approved');

    const fromReview = canTransitionStatus('under_review', 'assigned');
    expect(fromReview.allowed).toBe(false);
    expect(fromReview.reason).toContain('approved');
  });

  it('blocks skipping stages and preserves Rejected as a separate terminal status', () => {
    expect(canTransitionStatus('submitted', 'approved').allowed).toBe(false);
    expect(canTransitionStatus('submitted', 'resolved').allowed).toBe(false);
    expect(canTransitionStatus('submitted', 'rejected').allowed).toBe(true);
    expect(canTransitionStatus('under_review', 'rejected').allowed).toBe(true);
    expect(canTransitionStatus('approved', 'rejected').allowed).toBe(true);
    expect(canTransitionStatus('rejected', 'approved').allowed).toBe(false);
    expect(canTransitionStatus('resolved', 'assigned').allowed).toBe(false);
    expect(canTransitionStatus('resolved', 'under_review', false).allowed).toBe(false);
    expect(canTransitionStatus('resolved', 'under_review', true).allowed).toBe(true);
  });

  it('maps status transitions to proper RBAC permissions', () => {
    expect(getRequiredPermissionForTransition('approved')).toBe('complaint:approve');
    expect(getRequiredPermissionForTransition('assigned')).toBe('complaint:assign');
    expect(getRequiredPermissionForTransition('rejected')).toBe('complaint:reject');
  });
});

describe('Transparent Rule-Based Priority & Language Detection', () => {
  it('elevates life-safety hazards with transparent reasons', () => {
    const res = calculateRuleBasedPriority({
      categoryId: 4,
      title: 'Live wire dangling near school bus stop',
      description: 'Sparking electric pole causing shock danger to children.',
    });
    expect(res.priority).toBe('critical');
    expect(res.reasons.length).toBeGreaterThan(1);
    expect(res.hazardTags).toContain('Electrical Hazard');
  });

  it('caps community upvote boost fairly', () => {
    const low = calculateRuleBasedPriority({
      categoryId: 6,
      title: 'Minor uneven footpath tile',
      description: 'Small cracked slab on quiet lane.',
      upvoteCount: 0,
    });
    const high = calculateRuleBasedPriority({
      categoryId: 6,
      title: 'Minor uneven footpath tile',
      description: 'Small cracked slab on quiet lane.',
      upvoteCount: 500,
    });
    expect(high.score - low.score).toBe(10);
  });

  it('detects English, Kannada, mixed, and Kanglish text', () => {
    expect(detectTextLanguage('Deep pothole on MG Road')).toBe('en');
    expect(detectTextLanguage('ರಸ್ತೆ ಗುಂಡಿ ಇದೆ')).toBe('kn');
    expect(detectTextLanguage('MG Road ನಲ್ಲಿ ಗುಂಡಿ ಇದೆ')).toBe('kn-en');
    expect(detectTextLanguage('Neeru leak agide on main road')).toBe('kn-en');
  });
});

describe('Security Regression Helpers', () => {
  it('preserves explicit HTTP status codes via HttpError', async () => {
    const { HttpError } = await import('../src/utils/httpError.js');
    const err = new HttpError(415, 'Unsupported image type.');
    expect(err.statusCode).toBe(415);
    expect(err.message).toBe('Unsupported image type.');
    expect(err instanceof Error).toBe(true);
  });

  it('rejects untrusted client-supplied AI metadata fields in createComplaintSchema', async () => {
    const { createComplaintSchema } = await import('../src/utils/validation.js');
    const parsed = createComplaintSchema.parse({
      title: 'Test road pothole',
      description: 'Large crater near main bus stop',
      categoryId: 1,
      lat: 12.9352,
      lng: 77.6245,
      address: 'Koramangala 80ft Road',
      aiSuggestion: { confidence: 0.99, isLikelySpam: false, modelName: 'spoofed' },
    });
    expect('aiSuggestion' in parsed).toBe(false);
    expect('priority' in parsed).toBe(false);
  });

  it('validates media UUIDs and rejects path traversal strings', async () => {
    const { z } = await import('zod');
    const uuidSchema = z.string().uuid();
    expect(uuidSchema.safeParse('../../.env').success).toBe(false);
    expect(uuidSchema.safeParse('10027b1c-60e8-4233-8f2b-62281ffeb2b8').success).toBe(true);
  });
});

describe('Geo Distance, Similarity & Crypto Utilities', () => {
  it('calculates Haversine distance accurately', () => {
    const same = haversineMeters(12.9352, 77.6245, 12.9352, 77.6245);
    expect(same).toBe(0);
    const nearby = haversineMeters(12.9352, 77.6245, 12.9362, 77.6245);
    expect(nearby).toBeGreaterThan(90);
    expect(nearby).toBeLessThan(130);
  });

  it('computes cosine similarity correctly', () => {
    expect(cosineSimilarity([1, 0, 0], [1, 0, 0])).toBeCloseTo(1, 5);
    expect(cosineSimilarity([1, 0, 0], [0, 1, 0])).toBeCloseTo(0, 5);
    expect(cosineSimilarity([1, 0], [1, 0, 0])).toBeNull();
  });

  it('hashes deterministically and compares tokens safely', () => {
    expect(sha256('abc')).toBe(sha256('abc'));
    expect(hashIp('127.0.0.1', 'salt')).not.toBe('127.0.0.1');
    expect(safeCompare('secret123', 'secret123')).toBe(true);
    expect(safeCompare('secret123', 'secret124')).toBe(false);
  });
});
