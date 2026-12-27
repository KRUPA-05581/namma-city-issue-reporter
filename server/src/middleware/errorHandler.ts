import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import multer from 'multer';
import { Prisma } from '@prisma/client';
import { HttpError } from '../utils/httpError.js';

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Validation failed.',
      details: err.flatten().fieldErrors,
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    res.status(400).json({
      error: err.code === 'LIMIT_FILE_SIZE' ? 'Uploaded image exceeds the 5 MB limit.' : err.message,
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    console.error('[Database Init Error]', err.message);
    res.status(503).json({
      error: 'Database service is currently unavailable. Please ensure PostgreSQL is running and try again.',
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P1001' || err.code === 'P1002' || err.code === 'P1003' || err.code === 'P1017') {
      console.error('[Database Connection Error]', err.code, err.message);
      res.status(503).json({
        error: 'Database connection failed. Please ensure PostgreSQL is running and try again.',
      });
      return;
    }
    if (err.code === 'P2002') {
      res.status(409).json({ error: 'A record with that unique value already exists.' });
      return;
    }
    if (err.code === 'P2025') {
      res.status(404).json({ error: 'Requested record was not found.' });
      return;
    }
    if (err.code === 'P2023') {
      res.status(400).json({ error: 'Invalid identifier format.' });
      return;
    }
  }

  // Never leak stack traces, local file paths, or raw Prisma query details to clients
  console.error('[API Error]', err);
  res.status(500).json({
    error: 'An unexpected server error occurred.',
  });
}
