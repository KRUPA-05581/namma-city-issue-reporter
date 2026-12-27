import fs from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../db/prisma.js';
import { env } from '../config/env.js';

/**
 * Safely deletes:
 * 1) Orphaned uploaded media rows (complaintId IS NULL) older than 24 hours + disk files
 * 2) Expired or revoked sessions older than 24 hours
 */
export async function runMaintenanceCleanup(): Promise<{ orphansRemoved: number; sessionsRemoved: number }> {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  let orphansRemoved = 0;
  let sessionsRemoved = 0;

  try {
    const orphans = await prisma.complaintMedia.findMany({
      where: {
        complaintId: null,
        createdAt: { lt: cutoff },
      },
      select: { id: true, storageKey: true },
    });

    const uploadDir = path.resolve(env.UPLOAD_DIR);
    for (const item of orphans) {
      if (item.storageKey) {
        const target = path.join(uploadDir, path.basename(item.storageKey));
        if (target.startsWith(uploadDir)) {
          await fs.unlink(target).catch(() => undefined);
        }
      }
      await prisma.complaintMedia.delete({ where: { id: item.id } }).catch(() => undefined);
      orphansRemoved++;
    }

    const delSessions = await prisma.session.deleteMany({
      where: {
        OR: [{ expiresAt: { lt: cutoff } }, { revokedAt: { lt: cutoff } }],
      },
    });
    sessionsRemoved = delSessions.count;
  } catch (err) {
    console.warn('[Maintenance] Cleanup skipped:', err instanceof Error ? err.message : err);
  }

  return { orphansRemoved, sessionsRemoved };
}

export function startMaintenanceSchedule(): NodeJS.Timeout {
  // Run periodically every 6 hours without blocking startup
  const interval = setInterval(() => {
    void runMaintenanceCleanup();
  }, 6 * 60 * 60 * 1000);
  interval.unref();
  return interval;
}
