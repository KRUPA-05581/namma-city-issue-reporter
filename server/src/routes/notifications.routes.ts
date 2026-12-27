import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';

export const notificationsRouter = Router();

const uuidSchema = z.string().uuid();

// Only return notifications belonging strictly to the authenticated user (never broadcast anonymous reports)
notificationsRouter.get('/', async (req, res, next) => {
  try {
    if (!req.user || req.user.mustChangePassword) {
      res.json({ items: [] });
      return;
    }

    const items = await prisma.notification.findMany({
      where: { recipientUserId: req.user.id },
      include: { complaint: { select: { trackingCode: true } } },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });

    res.json({
      items: items.map((n) => ({
        id: n.id,
        complaintId: n.complaint.trackingCode,
        titleEn: n.titleEn,
        titleKn: n.titleKn,
        messageEn: n.messageEn,
        messageKn: n.messageKn,
        timestamp: n.createdAt.toISOString(),
        read: n.isRead,
        type: n.type,
      })),
    });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.patch('/:id/read', requireAuth, async (req, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid notification identifier.' });
      return;
    }

    await prisma.notification.updateMany({
      where: { id: idCheck.data, recipientUserId: req.user!.id },
      data: { isRead: true },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

notificationsRouter.post('/read-all', requireAuth, async (req, res, next) => {
  try {
    await prisma.notification.updateMany({
      where: { recipientUserId: req.user!.id, isRead: false },
      data: { isRead: true },
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});
