import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { getAllowedOrigins, isProd } from './config/env.js';
import { prisma } from './db/prisma.js';
import { attachSession } from './middleware/auth.js';
import { verifyCsrfOrigin } from './middleware/csrf.js';
import { generalLimiter } from './middleware/rateLimit.js';
import { errorHandler } from './middleware/errorHandler.js';
import { authRouter } from './routes/auth.routes.js';
import { complaintsRouter } from './routes/complaints.routes.js';
import { adminRouter } from './routes/admin.routes.js';
import { mediaRouter } from './routes/media.routes.js';
import { locationsRouter } from './routes/locations.routes.js';
import { analyticsRouter } from './routes/analytics.routes.js';
import { notificationsRouter } from './routes/notifications.routes.js';
import { aiRouter } from './routes/ai.routes.js';
import { checkAiServiceHealth } from './services/aiClient.js';

export const app = express();

app.set('trust proxy', 1);

app.use(
  helmet({
    crossOriginResourcePolicy: { policy: 'same-site' },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
    // HSTS is emitted explicitly below only when the request arrived over HTTPS
    hsts: false,
  })
);

app.use((req, res, next) => {
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (isProd && (req.secure || req.get('x-forwarded-proto') === 'https')) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});

const allowedOrigins = getAllowedOrigins();

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow non-browser or same-origin requests with no Origin header
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  })
);

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());
app.use(generalLimiter);
app.use(verifyCsrfOrigin);
app.use(attachSession);

app.get('/api/v1/health', async (_req, res) => {
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }
  const ai = await checkAiServiceHealth();
  res.status(dbOk ? 200 : 503).json({
    status: dbOk ? 'ok' : 'degraded',
    database: dbOk ? 'connected' : 'unreachable',
    aiService: ai,
  });
});

app.use('/api/v1/auth', authRouter);
app.use('/api/v1/complaints', complaintsRouter);
app.use('/api/v1/admin', adminRouter);
app.use('/api/v1/media', mediaRouter);
app.use('/api/v1/locations', locationsRouter);
app.use('/api/v1/analytics', analyticsRouter);
app.use('/api/v1/notifications', notificationsRouter);
app.use('/api/v1/ai', aiRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use(errorHandler);
