import { app } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';
import { startMaintenanceSchedule } from './services/maintenanceService.js';

const maintenanceTimer = startMaintenanceSchedule();

const server = app.listen(env.PORT, async () => {
  console.log(`Namma City API listening on http://localhost:${env.PORT}`);
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log('Database connection verified.');
  } catch (err) {
    console.error(
      'Database is unreachable at startup. Ensure PostgreSQL is running (e.g. `npm run db:start` in server/):',
      err instanceof Error ? err.message : err
    );
  }
});

server.on('error', (err: NodeJS.ErrnoException) => {
  clearInterval(maintenanceTimer);
  if (err.code === 'EADDRINUSE') {
    console.error(`Port ${env.PORT} is already in use by another process.`);
  } else {
    console.error('Failed to start Namma City API server:', err.message);
  }
  process.exit(1);
});

async function shutdown() {
  console.log('Shutting down gracefully...');
  clearInterval(maintenanceTimer);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
