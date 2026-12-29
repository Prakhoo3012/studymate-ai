import { User } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { clearSessionCookie, SESSION_COOKIE } from '../utils/cookies.js';
import { verifySessionToken } from '../utils/jwt.js';

/** Require a valid session cookie; attaches `req.auth`. */
export async function requireAuth(req, res, next) {
  const token = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== 'string' || token.length === 0) {
    throw AppError.unauthorized();
  }

  let claims;
  try {
    claims = verifySessionToken(token);
  } catch {
    clearSessionCookie(res);
    throw AppError.unauthorized('Your session has expired. Please sign in again.', 'SESSION_INVALID');
  }

  const user = await User.findById(claims.sub).select('name email role preferences createdAt tokenVersion').lean();

  if (!user || user.tokenVersion !== claims.tv) {
    clearSessionCookie(res);
    throw AppError.unauthorized('Your session has expired. Please sign in again.', 'SESSION_INVALID');
  }

  req.auth = { userId: user._id, user };
  next();
}

/** Read the authenticated user in a handler that runs after `requireAuth`. */
export function getAuth(req) {
  if (!req.auth) throw AppError.unauthorized();
  return req.auth;
}
