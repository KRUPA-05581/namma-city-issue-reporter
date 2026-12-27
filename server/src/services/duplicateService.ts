import { prisma } from '../db/prisma.js';
import { haversineMeters } from './locationService.js';

function tokenize(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 2)
  );
}

function jaccardSimilarity(a: string, b: string): number {
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function cosineSimilarity(a: number[] | null | undefined, b: number[] | null | undefined): number | null {
  if (!a || !b || a.length === 0 || a.length !== b.length) return null;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return null;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function hammingDistanceHex(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return Infinity;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

export interface DuplicateMatch {
  id: string;
  trackingCode: string;
  title: string;
  status: string;
  upvoteCount: number;
  distanceMeters: number;
  textSimilarity: number;
  imageMatched: boolean;
  similarityScore: number; // 0-100
  submittedAt: string;
}

export async function findPotentialDuplicates(params: {
  lat: number;
  lng: number;
  categoryId: number;
  title: string;
  description: string;
  thresholdMeters?: number;
  textEmbedding?: number[] | null;
  sha256Hash?: string | null;
  perceptualHash?: string | null;
}): Promise<{ isPotentialDuplicate: boolean; matches: DuplicateMatch[]; reason: string }> {
  const threshold = params.thresholdMeters ?? 250;
  // Coarse bounding-box prefilter before exact Haversine (~0.02 deg ≈ 2.2 km)
  const active = await prisma.complaint.findMany({
    where: {
      deletedAt: null,
      status: { notIn: ['resolved', 'rejected'] },
      lat: { gte: params.lat - 0.025, lte: params.lat + 0.025 },
      lng: { gte: params.lng - 0.025, lte: params.lng + 0.025 },
    },
    select: {
      id: true,
      trackingCode: true,
      title: true,
      description: true,
      categoryId: true,
      status: true,
      upvoteCount: true,
      lat: true,
      lng: true,
      textEmbedding: true,
      submittedAt: true,
      media: {
        where: { mediaType: 'evidence' },
        select: { sha256Hash: true, perceptualHash: true },
      },
    },
  });

  const inputText = `${params.title} ${params.description}`.trim();
  const matches: DuplicateMatch[] = [];

  for (const c of active) {
    const dist = haversineMeters(params.lat, params.lng, c.lat, c.lng);
    if (dist > threshold) continue;

    const sameCategory = c.categoryId === params.categoryId;
    const storedEmbedding = Array.isArray(c.textEmbedding) ? (c.textEmbedding as number[]) : null;
    const cos = cosineSimilarity(params.textEmbedding, storedEmbedding);
    const lexical = inputText ? jaccardSimilarity(inputText, `${c.title} ${c.description}`) : 0;
    const textSim = cos !== null ? Math.max(0, cos) : lexical;

    let imageMatched = false;
    if (params.sha256Hash || params.perceptualHash) {
      for (const m of c.media) {
        if (params.sha256Hash && m.sha256Hash && params.sha256Hash === m.sha256Hash) {
          imageMatched = true;
          break;
        }
        if (
          params.perceptualHash &&
          m.perceptualHash &&
          hammingDistanceHex(params.perceptualHash, m.perceptualHash) <= 8
        ) {
          imageMatched = true;
          break;
        }
      }
    }

    const distanceScore = Math.max(0, 50 * (1 - dist / threshold));
    const categoryScore = sameCategory ? 30 : dist <= 100 ? 12 : 0;
    const textScore = Math.round(textSim * 25);
    const imageScore = imageMatched ? 30 : 0;
    const score = Math.min(100, Math.round(distanceScore + categoryScore + textScore + imageScore));

    if (score >= 45 || (sameCategory && dist <= 120) || imageMatched) {
      matches.push({
        id: c.id,
        trackingCode: c.trackingCode,
        title: c.title,
        status: c.status,
        upvoteCount: c.upvoteCount,
        distanceMeters: dist,
        textSimilarity: Number(textSim.toFixed(2)),
        imageMatched,
        similarityScore: score,
        submittedAt: c.submittedAt.toISOString(),
      });
    }
  }

  matches.sort((a, b) => b.similarityScore - a.similarityScore);
  const top = matches[0];
  const isPotentialDuplicate = Boolean(top && (top.similarityScore >= 55 || top.imageMatched));

  return {
    isPotentialDuplicate,
    matches: matches.slice(0, 3),
    reason: top
      ? `Similar issue "${top.title}" was already reported ${top.distanceMeters} meters away on ${new Date(
          top.submittedAt
        ).toLocaleDateString()}.`
      : 'No similar nearby complaints detected.',
  };
}
