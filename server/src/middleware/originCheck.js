import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF defense in depth: browsers send an Origin header on state-changing
 * requests. Reject any that does not come from the configured frontend.
 * Requests without Origin (curl, server-to-server) are allowed; the session
 * cookie is SameSite=Lax, so a cross-site page cannot ride on it anyway.
 */
export function verifyOrigin(req, _res, next) {
  if (SAFE_METHODS.has(req.method)) return next();
  const origin = req.get('origin');
  if (!origin || env.CLIENT_ORIGIN.includes(origin)) return next();
  next(AppError.forbidden('Request origin is not allowed.', 'ORIGIN_NOT_ALLOWED'));
}
