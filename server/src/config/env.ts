import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  FRONTEND_ORIGIN: z
    .string()
    .min(1)
    .default('http://localhost:3000')
    .refine(
      (value) =>
        value
          .split(',')
          .map((item) => item.trim())
          .filter(Boolean)
          .every((item) => {
            try {
              const u = new URL(item);
              return u.protocol === 'http:' || u.protocol === 'https:';
            } catch {
              return false;
            }
          }),
      'FRONTEND_ORIGIN must be a valid http(s) URL or comma-separated list of URLs'
    ),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  SESSION_TTL_HOURS_ADMIN: z.coerce.number().int().min(1).max(72).default(8),
  SESSION_TTL_HOURS_CITIZEN: z.coerce.number().int().min(1).max(720).default(168),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_BYTES: z.coerce.number().int().min(1024).max(15 * 1024 * 1024).default(5 * 1024 * 1024),
  AI_SERVICE_URL: z.string().url().default('http://127.0.0.1:8000'),
  AI_INTERNAL_TOKEN: z.string().default(''),
  AI_TIMEOUT_MS: z.coerce.number().int().min(500).max(30000).default(8000),
  NOMINATIM_ENABLED: z
    .string()
    .optional()
    .transform((v) => v !== 'false'),
  NOMINATIM_BASE_URL: z.string().url().default('https://nominatim.openstreetmap.org'),
  NOMINATIM_USER_AGENT: z.string().default('NammaCityIssueReporter/1.0 (local-development)'),
  USE_POSTGIS: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  VOTER_SALT: z.string().default('local-dev-voter-salt-change-in-production'),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';

if (isProd) {
  if (!env.VOTER_SALT || env.VOTER_SALT === 'local-dev-voter-salt-change-in-production' || env.VOTER_SALT.length < 16) {
    console.error('Invalid environment configuration: VOTER_SALT must be explicitly set to a strong secret (>= 16 chars) in production.');
    process.exit(1);
  }
  if (!env.AI_INTERNAL_TOKEN) {
    console.warn('[Security Warning] AI_INTERNAL_TOKEN is not set in production; requests to the AI service will fail closed.');
  }
}

/**
 * Returns the normalized set of allowed frontend origins for CORS and CSRF checks.
 * Supports comma-separated FRONTEND_ORIGIN entries and, outside production,
 * automatically allows localhost <-> 127.0.0.1 equivalents on the same port.
 */
export function getAllowedOrigins(): Set<string> {
  const allowed = new Set<string>();
  const rawOrigins = env.FRONTEND_ORIGIN.split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  for (const raw of rawOrigins) {
    try {
      const url = new URL(raw);
      allowed.add(url.origin);
      if (!isProd) {
        if (url.hostname === 'localhost') {
          const alt = new URL(url.origin);
          alt.hostname = '127.0.0.1';
          allowed.add(alt.origin);
        } else if (url.hostname === '127.0.0.1') {
          const alt = new URL(url.origin);
          alt.hostname = 'localhost';
          allowed.add(alt.origin);
        }
      }
    } catch {
      // ignore invalid entries (already validated by Zod)
    }
  }

  return allowed;
}
