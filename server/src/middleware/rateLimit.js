import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const handler = (_req, res) =>
  res.status(429).json({
    error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.' },
  });

const common = {
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  skip: () => !env.RATE_LIMIT_ENABLED,
  handler,
};

// In-memory stores are per process. When the API runs on several instances
// (Phase 8), switch these to a Redis store.

/** Broad limit for the whole API. */
export const apiLimiter = rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 600 });

/** Tight limit on credential endpoints to slow down guessing. */
export const authLimiter = rateLimit({ ...common, windowMs: 15 * 60 * 1000, limit: 20 });

/** Uploads per signed-in user (runs after requireAuth, so the user is known). */
export const uploadLimiter = rateLimit({
  ...common,
  windowMs: 60 * 60 * 1000,
  limit: 100,
  keyGenerator: (req) => `user:${req.auth?.userId.toString()}`,
});

/** AI generation (lessons, chat answers, quizzes) per signed-in user: these cost money. */
export const aiLimiter = rateLimit({
  ...common,
  windowMs: 60 * 60 * 1000,
  limit: 150,
  keyGenerator: (req) => `ai:${req.auth?.userId.toString()}`,
});
