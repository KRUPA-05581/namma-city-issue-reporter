import { prisma } from '../db/prisma.js';
import { env } from '../config/env.js';

export interface WardMatch {
  id: number | null;
  wardNumber: number | null;
  wardName: string;
  wardLabel: string;
  zone: string;
  matchType: 'postgis' | 'polygon' | 'nearest_center' | 'unmatched';
}

export function haversineMeters(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371e3;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

// Ray-casting point-in-polygon check for [lng, lat] GeoJSON rings
function pointInRing(lng: number, lat: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect = yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function pointInGeoJson(lng: number, lat: number, geojson: unknown): boolean {
  if (!geojson || typeof geojson !== 'object') return false;
  const g = geojson as { type?: string; coordinates?: unknown };
  if (g.type === 'Polygon' && Array.isArray(g.coordinates)) {
    const rings = g.coordinates as number[][][];
    if (rings.length === 0 || !pointInRing(lng, lat, rings[0])) return false;
    return !rings.slice(1).some((hole) => pointInRing(lng, lat, hole));
  }
  if (g.type === 'MultiPolygon' && Array.isArray(g.coordinates)) {
    const polys = g.coordinates as number[][][][];
    return polys.some((poly) => {
      if (poly.length === 0 || !pointInRing(lng, lat, poly[0])) return false;
      return !poly.slice(1).some((hole) => pointInRing(lng, lat, hole));
    });
  }
  return false;
}

/**
 * Resolves coordinates to a Bengaluru ward:
 * 1) PostGIS ST_Contains() when USE_POSTGIS=true
 * 2) GeoJSON polygon containment when boundaryGeoJson is loaded
 * 3) Nearest verified ward center (clearly labeled `nearest_center`) within 15 km
 */
export async function resolveWardByCoordinates(lat: number, lng: number): Promise<WardMatch> {
  if (env.USE_POSTGIS) {
    try {
      const rows = await prisma.$queryRaw<
        Array<{ id: number; ward_number: number; ward_name: string; zone: string }>
      >`
        SELECT id, ward_number, ward_name, zone
        FROM wards
        WHERE boundary IS NOT NULL
          AND ST_Contains(boundary, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326))
        LIMIT 1
      `;
      if (rows.length > 0) {
        const w = rows[0];
        return {
          id: w.id,
          wardNumber: w.ward_number,
          wardName: w.ward_name,
          wardLabel: `${w.ward_name} (Ward ${w.ward_number})`,
          zone: w.zone,
          matchType: 'postgis',
        };
      }
    } catch (err) {
      console.warn('PostGIS lookup unavailable, falling back to GeoJSON/center match:', err);
    }
  }

  const wards = await prisma.ward.findMany();
  for (const w of wards) {
    if (w.boundaryGeoJson && pointInGeoJson(lng, lat, w.boundaryGeoJson)) {
      return {
        id: w.id,
        wardNumber: w.wardNumber,
        wardName: w.wardName,
        wardLabel: `${w.wardName} (Ward ${w.wardNumber})`,
        zone: w.zone,
        matchType: 'polygon',
      };
    }
  }

  let closest: (typeof wards)[number] | null = null;
  let minDistance = Infinity;
  for (const w of wards) {
    if (typeof w.centerLat === 'number' && typeof w.centerLng === 'number') {
      const dist = haversineMeters(lat, lng, w.centerLat, w.centerLng);
      if (dist < minDistance) {
        minDistance = dist;
        closest = w;
      }
    }
  }

  if (closest && minDistance <= 15000) {
    return {
      id: closest.id,
      wardNumber: closest.wardNumber,
      wardName: closest.wardName,
      wardLabel: `${closest.wardName} (Ward ${closest.wardNumber})`,
      zone: closest.zone,
      matchType: 'nearest_center',
    };
  }

  return {
    id: null,
    wardNumber: null,
    wardName: 'Outside seeded wards',
    wardLabel: 'Ward pending verification',
    zone: 'Bengaluru',
    matchType: 'unmatched',
  };
}

// Enforce Nominatim policy: max 1 request/sec globally across the server
let lastNominatimRequestAt = 0;

export async function reverseGeocodeCached(lat: number, lng: number): Promise<string | null> {
  const coordKey = `${lat.toFixed(4)},${lng.toFixed(4)}`;

  const cached = await prisma.geocodeCache.findUnique({ where: { coordKey } });
  if (cached) {
    return cached.address;
  }

  if (!env.NOMINATIM_ENABLED) {
    return null;
  }

  const now = Date.now();
  const waitMs = Math.max(0, 1100 - (now - lastNominatimRequestAt));
  if (waitMs > 0) {
    return null; // Respect 1 req/s strictly instead of stalling concurrent callers
  }
  lastNominatimRequestAt = now;

  try {
    const url = new URL('/reverse', env.NOMINATIM_BASE_URL);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('lat', String(lat));
    url.searchParams.set('lon', String(lng));
    url.searchParams.set('zoom', '18');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(url.toString(), {
      headers: {
        'User-Agent': env.NOMINATIM_USER_AGENT,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) return null;
    const data = (await res.json()) as { display_name?: string };
    const address = data.display_name?.trim();
    if (!address) return null;

    await prisma.geocodeCache.upsert({
      where: { coordKey },
      update: { address },
      create: { coordKey, address, provider: 'nominatim' },
    });

    return address;
  } catch {
    return null;
  }
}
