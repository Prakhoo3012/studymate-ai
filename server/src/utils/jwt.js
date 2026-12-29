import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const ISSUER = 'studymate-api';
const AUDIENCE = 'studymate-web';

export function signSessionToken(userId, tokenVersion) {
  return jwt.sign({ tv: tokenVersion }, env.JWT_SECRET, {
    algorithm: 'HS256',
    subject: userId,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: `${env.SESSION_TTL_DAYS}d`,
  });
}

/** Verify a session token. Throws if it is invalid, expired or malformed. */
export function verifySessionToken(token) {
  const payload = jwt.verify(token, env.JWT_SECRET, {
    algorithms: ['HS256'],
    issuer: ISSUER,
    audience: AUDIENCE,
  });
  if (typeof payload !== 'object' || typeof payload.sub !== 'string' || typeof payload.tv !== 'number') {
    throw new Error('Malformed session token');
  }
  return { sub: payload.sub, tv: payload.tv };
}
