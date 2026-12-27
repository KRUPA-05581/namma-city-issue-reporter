import { Prisma } from '@prisma/client';

/**
 * Generates collision-free sequential tracking IDs inside a DB transaction.
 * Example: NC-BLR-2026-00011
 */
export async function generateTrackingCode(tx: Prisma.TransactionClient): Promise<string> {
  const year = new Date().getFullYear();
  const counter = await tx.trackingCounter.upsert({
    where: { year },
    update: { lastValue: { increment: 1 } },
    create: { year, lastValue: 1 },
  });
  return `NC-BLR-${year}-${String(counter.lastValue).padStart(5, '0')}`;
}
