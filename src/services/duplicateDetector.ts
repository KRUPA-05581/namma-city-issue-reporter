import { Complaint } from '../types';

/**
 * Calculates geographical distance (in meters) between two coordinates using the Haversine formula.
 */
export function calculateDistanceInMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371e3; // Earth radius in meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export interface DuplicateDetectionResult {
  isPotentialDuplicate: boolean;
  distanceMeters: number;
  matchedComplaint: Complaint | null;
  similarityScore: number; // 0 - 100
  reason: string;
}

/**
 * Scans existing complaints to detect potential duplicates nearby (within ~250m)
 * with identical or related categories and non-resolved statuses.
 */
export function checkForDuplicateComplaints(
  newLat: number,
  newLng: number,
  newCategoryId: number,
  existingComplaints: Complaint[],
  thresholdMeters: number = 250
): DuplicateDetectionResult {
  const activeComplaints = existingComplaints.filter(
    (c) => c.status !== 'resolved' && c.status !== 'rejected'
  );

  let closestMatch: Complaint | null = null;
  let minDistance = Infinity;

  for (const complaint of activeComplaints) {
    const dist = calculateDistanceInMeters(
      newLat,
      newLng,
      complaint.location.lat,
      complaint.location.lng
    );

    if (dist <= thresholdMeters) {
      // Prioritize same category match
      if (complaint.categoryId === newCategoryId) {
        if (dist < minDistance) {
          minDistance = dist;
          closestMatch = complaint;
        }
      } else if (!closestMatch && dist < 100) {
        // Very close proximity even if slightly different category
        minDistance = dist;
        closestMatch = complaint;
      }
    }
  }

  if (closestMatch) {
    const distanceScore = Math.max(0, 100 - (minDistance / thresholdMeters) * 50);
    const categoryScore = closestMatch.categoryId === newCategoryId ? 50 : 20;
    const similarityScore = Math.round(distanceScore + categoryScore);

    return {
      isPotentialDuplicate: similarityScore >= 60,
      distanceMeters: minDistance,
      matchedComplaint: closestMatch,
      similarityScore,
      reason: `Similar issue "${closestMatch.title}" was already reported ${minDistance} meters away on ${new Date(
        closestMatch.submittedAt
      ).toLocaleDateString()}.`,
    };
  }

  return {
    isPotentialDuplicate: false,
    distanceMeters: 0,
    matchedComplaint: null,
    similarityScore: 0,
    reason: 'No similar nearby complaints detected.',
  };
}
