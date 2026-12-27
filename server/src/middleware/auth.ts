import { Request, Response, NextFunction } from 'express';
import { prisma } from '../db/prisma.js';
import { sha256 } from '../utils/crypto.js';
import { env, isProd } from '../config/env.js';

export const SESSION_COOKIE_NAME = 'nc_session';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: string;
  departmentId: number | null;
  mustChangePassword: boolean;
  permissions: string[];
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}

export function setSessionCookie(res: Response, token: string, ttlHours: number): void {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd || env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
    maxAge: ttlHours * 60 * 60 * 1000,
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd || env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
  });
}

export async function attachSession(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (!rawToken || typeof rawToken !== 'string') {
      next();
      return;
    }

    const tokenHash = sha256(rawToken);
    const session = await prisma.session.findUnique({
      where: { tokenHash },
      include: {
        user: {
          include: {
            role: {
              include: {
                permissions: { include: { permission: true } },
              },
            },
            officerProfile: true,
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt.getTime() < Date.now() ||
      !session.user.isActive
    ) {
      next();
      return;
    }

    req.user = {
      id: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      role: session.user.role.name,
      departmentId: session.user.officerProfile?.departmentId ?? null,
      mustChangePassword: session.user.mustChangePassword,
      permissions: session.user.role.permissions.map((rp) => rp.permission.code),
      sessionId: session.id,
    };
    next();
  } catch (err) {
    next(err);
  }
}

export function requireAuthAllowTempPassword(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.mustChangePassword) {
    res.status(403).json({
      error: 'Password change required before accessing this resource.',
      code: 'MUST_CHANGE_PASSWORD',
    });
    return;
  }
  next();
}

export function requireRole(...roles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.mustChangePassword) {
      res.status(403).json({
        error: 'Password change required before accessing this resource.',
        code: 'MUST_CHANGE_PASSWORD',
      });
      return;
    }
    if (!roles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to access this resource.' });
      return;
    }
    next();
  };
}

export function requirePermission(permissionCode: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    if (req.user.mustChangePassword) {
      res.status(403).json({
        error: 'Password change required before accessing this resource.',
        code: 'MUST_CHANGE_PASSWORD',
      });
      return;
    }
    if (!req.user.permissions.includes(permissionCode)) {
      res.status(403).json({ error: `Missing required permission: ${permissionCode}` });
      return;
    }
    next();
  };
}
