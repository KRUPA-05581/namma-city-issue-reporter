import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

const disabledInTest = () => env.NODE_ENV === 'test';

export const generalLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 180,
  standardHeaders: true,
  legacyHeaders: false,
  skip: disabledInTest,
  message: { error: 'Too many requests. Please slow down and try again.' },
});

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  skip: disabledInTest,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
});

export const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: disabledInTest,
  message: { error: 'Too many accounts created from this network. Please try later.' },
});

export const complaintSubmitLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  skip: disabledInTest,
  message: { error: 'Submission limit reached. Please wait before reporting again.' },
});

export const aiLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  skip: disabledInTest,
  message: { error: 'AI analysis rate limit reached. Please choose the category manually or wait.' },
});

export const upvoteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: disabledInTest,
  message: { error: 'Too many upvote actions. Please try again shortly.' },
});
