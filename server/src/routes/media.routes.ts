import path from 'node:path';
import fs from 'node:fs';
import { Router } from 'express';
import { z } from 'zod';
import { MediaType } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { env } from '../config/env.js';
import { processAndSaveImage, uploadSingleImage } from '../middleware/upload.js';
import { complaintSubmitLimiter } from '../middleware/rateLimit.js';

export const mediaRouter = Router();

const uuidSchema = z.string().uuid();

mediaRouter.post(
  '/upload',
  complaintSubmitLimiter,
  uploadSingleImage.single('file'),
  async (req, res, next) => {
    try {
      if (!req.file) {
        res.status(400).json({ error: 'No image file provided.' });
        return;
      }

      const requestedType = req.body?.mediaType === 'resolution_proof' ? 'resolution_proof' : 'evidence';
      if (requestedType === 'resolution_proof' && (!req.user || !['admin', 'officer'].includes(req.user.role))) {
        res.status(403).json({ error: 'Only municipal officers or admins can upload resolution proof.' });
        return;
      }

      const processed = await processAndSaveImage(req.file.buffer);
      const media = await prisma.complaintMedia.create({
        data: {
          mediaType: requestedType as MediaType,
          storageKey: processed.storageKey,
          mimeType: processed.mimeType,
          fileSizeBytes: processed.fileSizeBytes,
          widthPx: processed.widthPx,
          heightPx: processed.heightPx,
          sha256Hash: processed.sha256Hash,
          uploadedByUserId: req.user?.id ?? null,
          isPublic: true,
        },
        select: { id: true, mediaType: true, mimeType: true, fileSizeBytes: true, widthPx: true, heightPx: true },
      });

      res.status(201).json({
        mediaId: media.id,
        url: `/api/v1/media/${media.id}`,
        width: media.widthPx,
        height: media.heightPx,
        sizeBytes: media.fileSizeBytes,
      });
    } catch (err) {
      next(err);
    }
  }
);

mediaRouter.get('/:id', async (req, res, next) => {
  try {
    const idCheck = uuidSchema.safeParse(String(req.params.id));
    if (!idCheck.success) {
      res.status(400).json({ error: 'Invalid media identifier.' });
      return;
    }

    const media = await prisma.complaintMedia.findUnique({
      where: { id: idCheck.data },
      select: { storageKey: true, externalUrl: true, mimeType: true, isPublic: true },
    });
    if (!media || !media.isPublic) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }

    if (media.externalUrl && !media.storageKey) {
      try {
        const target = new URL(media.externalUrl);
        if (target.protocol !== 'http:' && target.protocol !== 'https:') {
          res.status(404).json({ error: 'Invalid external image URL.' });
          return;
        }
        res.redirect(target.toString());
        return;
      } catch {
        res.status(404).json({ error: 'Invalid external image URL.' });
        return;
      }
    }

    if (!media.storageKey) {
      res.status(404).json({ error: 'Image file missing.' });
      return;
    }

    // Prevent path traversal strictly by basename
    const uploadDir = path.resolve(env.UPLOAD_DIR);
    const safeName = path.basename(media.storageKey);
    const fullPath = path.join(uploadDir, safeName);
    if (!fullPath.startsWith(uploadDir) || !fs.existsSync(fullPath)) {
      res.status(404).json({ error: 'Image file unavailable.' });
      return;
    }

    res.setHeader('Content-Type', media.mimeType || 'image/webp');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.sendFile(fullPath);
  } catch (err) {
    next(err);
  }
});
