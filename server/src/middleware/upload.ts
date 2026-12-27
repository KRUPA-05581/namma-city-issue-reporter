import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import sharp, { type Metadata, type OutputInfo } from 'sharp';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_SHARP_FORMATS = new Set(['jpeg', 'png', 'webp']);

export const uploadSingleImage = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: env.MAX_UPLOAD_BYTES,
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      cb(new HttpError(415, 'Only JPEG, PNG, and WebP images are permitted.'));
      return;
    }
    cb(null, true);
  },
});

export interface ProcessedImage {
  storageKey: string;
  filePath: string;
  mimeType: string;
  fileSizeBytes: number;
  widthPx: number;
  heightPx: number;
  sha256Hash: string;
}

/**
 * Validates actual image bytes (not just filename/MIME), blocks decompression bombs,
 * strips EXIF/GPS metadata by re-encoding to WebP, and stores under a random UUID.
 */
export async function processAndSaveImage(buffer: Buffer): Promise<ProcessedImage> {
  let metadata: Metadata;
  try {
    metadata = await sharp(buffer, { limitInputPixels: 4096 * 4096 }).metadata();
  } catch {
    throw new HttpError(400, 'Uploaded file content is not a valid JPEG, PNG, or WebP image.');
  }
  if (!metadata.format || !ALLOWED_SHARP_FORMATS.has(metadata.format)) {
    throw new HttpError(415, 'Uploaded file content is not a valid JPEG, PNG, or WebP image.');
  }

  let processed: { data: Buffer; info: OutputInfo };
  try {
    processed = await sharp(buffer, { limitInputPixels: 4096 * 4096 })
      .rotate() // Apply EXIF orientation then drop all metadata
      .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toBuffer({ resolveWithObject: true });
  } catch {
    throw new HttpError(400, 'Uploaded image could not be safely decoded.');
  }

  const uploadDir = path.resolve(env.UPLOAD_DIR);
  await fs.mkdir(uploadDir, { recursive: true });

  const storageKey = `${crypto.randomUUID()}.webp`;
  const filePath = path.join(uploadDir, storageKey);
  await fs.writeFile(filePath, processed.data);

  const sha256Hash = crypto.createHash('sha256').update(processed.data).digest('hex');

  return {
    storageKey,
    filePath,
    mimeType: 'image/webp',
    fileSizeBytes: processed.data.byteLength,
    widthPx: processed.info.width,
    heightPx: processed.info.height,
    sha256Hash,
  };
}
