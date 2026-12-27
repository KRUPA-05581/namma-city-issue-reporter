import { Request, Response, NextFunction } from 'express';
import { env, getAllowedOrigins } from '../config/env.js';

const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Defense-in-depth CSRF check for cookie-authenticated mutating requests.
 * Checks Origin (or Referer fallback) matches the configured frontend origin(s).
 */
export function verifyCsrfOrigin(req: Request, res: Response, next: NextFunction): void {
  if (!MUTATING_METHODS.has(req.method) || env.NODE_ENV === 'test') {
    next();
    return;
  }

  const originHeader = req.get('origin');
  const refererHeader = req.get('referer');

  // Allow non-browser CLI/health calls with no cookie & no origin
  if (!originHeader && !refererHeader) {
    if (req.cookies?.nc_session) {
      res.status(403).json({ error: 'Cross-site request blocked (missing Origin header).' });
      return;
    }
    next();
    return;
  }

  const allowedOrigins = getAllowedOrigins();
  allowedOrigins.add(`http://localhost:${env.PORT}`);
  allowedOrigins.add(`http://127.0.0.1:${env.PORT}`);

  const candidate = originHeader || refererHeader || '';

  try {
    const candidateOrigin = new URL(candidate).origin;
    if (!allowedOrigins.has(candidateOrigin)) {
      res.status(403).json({ error: 'Cross-site request blocked (invalid Origin).' });
      return;
    }
  } catch {
    res.status(403).json({ error: 'Cross-site request blocked (malformed Origin).' });
    return;
  }

  next();
}
