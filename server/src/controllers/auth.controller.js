import { getAuth } from '../middleware/auth.js';
import * as authService from '../services/auth.service.js';
import { clearSessionCookie, setSessionCookie } from '../utils/cookies.js';
import { serializeUser } from '../utils/serializers.js';
import { loginSchema, registerSchema } from '../validators/auth.schemas.js';

export async function register(req, res) {
  const input = registerSchema.parse(req.body);
  const { user, token } = await authService.registerUser(input);
  setSessionCookie(res, token);
  res.status(201).json({ user: serializeUser(user) });
}

export async function login(req, res) {
  const input = loginSchema.parse(req.body);
  const { user, token } = await authService.loginUser(input);
  setSessionCookie(res, token);
  res.json({ user: serializeUser(user) });
}

export async function logout(_req, res) {
  clearSessionCookie(res);
  res.status(204).end();
}

export async function logoutAll(req, res) {
  const { userId } = getAuth(req);
  await authService.revokeAllSessions(userId);
  clearSessionCookie(res);
  res.status(204).end();
}

export async function me(req, res) {
  res.json({ user: serializeUser(getAuth(req).user) });
}
