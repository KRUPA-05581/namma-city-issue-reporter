import { Router } from 'express';
import argon2 from 'argon2';
import { prisma } from '../db/prisma.js';
import { env } from '../config/env.js';
import { generateSessionToken, sha256 } from '../utils/crypto.js';
import { changePasswordSchema, loginSchema, registerSchema } from '../utils/validation.js';
import {
  clearSessionCookie,
  requireAuthAllowTempPassword,
  SESSION_COOKIE_NAME,
  setSessionCookie,
} from '../middleware/auth.js';
import { loginLimiter, registerLimiter } from '../middleware/rateLimit.js';
import { writeAuditLog } from '../services/auditService.js';

export const authRouter = Router();

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 15;

authRouter.post('/register', registerLimiter, async (req, res, next) => {
  try {
    const parsed = registerSchema.parse(req.body);
    const existing = await prisma.user.findUnique({ where: { email: parsed.email } });
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const citizenRole = await prisma.role.findUnique({ where: { name: 'citizen' } });
    if (!citizenRole) {
      res.status(500).json({ error: 'System roles are not initialized.' });
      return;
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
        passwordHash,
        fullName: parsed.fullName,
        roleId: citizenRole.id,
        citizenProfile: {
          create: { phone: parsed.phone || null },
        },
      },
      include: { role: { include: { permissions: { include: { permission: true } } } } },
    });

    const rawToken = generateSessionToken();
    const expiresAt = new Date(Date.now() + env.SESSION_TTL_HOURS_CITIZEN * 60 * 60 * 1000);
    await prisma.session.create({
      data: {
        userId: user.id,
        tokenHash: sha256(rawToken),
        ipAddress: req.ip || null,
        userAgent: req.get('user-agent') || null,
        expiresAt,
      },
    });
    setSessionCookie(res, rawToken, env.SESSION_TTL_HOURS_CITIZEN);

    await writeAuditLog({
      actorUserId: user.id,
      action: 'CITIZEN_REGISTERED',
      entityType: 'user',
      entityId: user.id,
      ipAddress: req.ip,
    });

    res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.name,
        departmentId: null,
        mustChangePassword: false,
        permissions: user.role.permissions.map((rp) => rp.permission.code),
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', loginLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: parsed.email },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
        officerProfile: true,
      },
    });

    // Generic error message avoids leaking whether email exists
    if (!user || !user.isActive) {
      await writeAuditLog({
        action: 'LOGIN_FAILED',
        entityType: 'user',
        entityId: parsed.email,
        newValue: { reason: 'unknown_or_inactive' },
        ipAddress: req.ip,
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (user.lockedUntil && user.lockedUntil.getTime() > Date.now()) {
      res.status(423).json({
        error: 'Account is temporarily locked due to repeated failed attempts. Try again later.',
      });
      return;
    }

    const passwordValid = await argon2.verify(user.passwordHash, parsed.password);
    if (!passwordValid) {
      const nextAttempts = user.failedLoginAttempts + 1;
      const shouldLock = nextAttempts >= MAX_FAILED_ATTEMPTS;
      await prisma.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: shouldLock ? 0 : nextAttempts,
          lockedUntil: shouldLock ? new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000) : null,
        },
      });
      await writeAuditLog({
        actorUserId: user.id,
        action: 'LOGIN_FAILED',
        entityType: 'user',
        entityId: user.id,
        newValue: { attempt: nextAttempts, locked: shouldLock },
        ipAddress: req.ip,
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const isStaff = ['admin', 'officer', 'moderator'].includes(user.role.name);
    const ttlHours = isStaff ? env.SESSION_TTL_HOURS_ADMIN : env.SESSION_TTL_HOURS_CITIZEN;
    const rawToken = generateSessionToken();

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
      }),
      prisma.session.create({
        data: {
          userId: user.id,
          tokenHash: sha256(rawToken),
          ipAddress: req.ip || null,
          userAgent: req.get('user-agent') || null,
          expiresAt: new Date(Date.now() + ttlHours * 60 * 60 * 1000),
        },
      }),
    ]);

    setSessionCookie(res, rawToken, ttlHours);
    await writeAuditLog({
      actorUserId: user.id,
      action: 'LOGIN_SUCCESS',
      entityType: 'user',
      entityId: user.id,
      ipAddress: req.ip,
    });

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.name,
        departmentId: user.officerProfile?.departmentId ?? null,
        mustChangePassword: user.mustChangePassword,
        permissions: user.role.permissions.map((rp) => rp.permission.code),
      },
    });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', async (req, res, next) => {
  try {
    const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
    if (rawToken && typeof rawToken === 'string') {
      await prisma.session.updateMany({
        where: { tokenHash: sha256(rawToken), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    clearSessionCookie(res);
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

authRouter.get('/me', requireAuthAllowTempPassword, (req, res) => {
  const u = req.user!;
  res.json({
    user: {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      departmentId: u.departmentId,
      mustChangePassword: u.mustChangePassword,
      permissions: u.permissions,
    },
  });
});

authRouter.post('/change-password', requireAuthAllowTempPassword, async (req, res, next) => {
  try {
    const parsed = changePasswordSchema.parse(req.body);
    const currentUser = req.user!;

    const isStaff = ['admin', 'officer', 'moderator'].includes(currentUser.role);
    if (isStaff && parsed.newPassword.length < 12) {
      res.status(400).json({ error: 'Staff/admin passwords must be at least 12 characters long.' });
      return;
    }

    const dbUser = await prisma.user.findUnique({ where: { id: currentUser.id } });
    if (!dbUser) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }

    const validCurrent = await argon2.verify(dbUser.passwordHash, parsed.currentPassword);
    if (!validCurrent) {
      res.status(401).json({ error: 'Current password is incorrect.' });
      return;
    }

    if (parsed.currentPassword === parsed.newPassword) {
      res.status(400).json({ error: 'New password must be different from your current password.' });
      return;
    }

    const newHash = await argon2.hash(parsed.newPassword, {
      type: argon2.argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    await prisma.$transaction([
      prisma.user.update({
        where: { id: currentUser.id },
        data: { passwordHash: newHash, mustChangePassword: false },
      }),
      // Revoke all other active sessions for this user
      prisma.session.updateMany({
        where: {
          userId: currentUser.id,
          id: { not: currentUser.sessionId },
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      }),
    ]);

    await writeAuditLog({
      actorUserId: currentUser.id,
      action: 'PASSWORD_CHANGED',
      entityType: 'user',
      entityId: currentUser.id,
      ipAddress: req.ip,
    });

    res.json({ ok: true, mustChangePassword: false });
  } catch (err) {
    next(err);
  }
});
