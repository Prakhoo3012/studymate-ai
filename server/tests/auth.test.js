import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app, ORIGIN, signUp } from './helpers.js';

const cookieHeader = (res) => {
  const raw = res.headers['set-cookie'];
  return raw?.find((cookie) => cookie.startsWith('sm_session=')) ?? '';
};

describe('auth', () => {
  it('registers a user, sets an HTTP-only session cookie, and never returns the password hash', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Ada', email: 'Ada@Example.edu', password: 'Password123' });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: 'Ada', email: 'ada@example.edu', role: 'student' });
    expect(res.body.user).not.toHaveProperty('passwordHash');
    expect(res.body.user).not.toHaveProperty('tokenVersion');
    const cookie = cookieHeader(res);
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
  });

  it('rejects a duplicate email case-insensitively', async () => {
    await signUp({ email: 'dup@example.edu' });
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Other', email: 'DUP@example.edu', password: 'Password123' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('validates registration input', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: '', email: 'not-an-email', password: 'short' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    const paths = res.body.error.details.map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });

  it('rejects unknown fields such as a role escalation attempt', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Eve', email: 'eve@example.edu', password: 'Password123', role: 'admin' });
    expect(res.status).toBe(400);
  });

  it('rejects Mongo operators smuggled into login', async () => {
    await signUp({ email: 'victim@example.edu' });
    const res = await request(app)
      .post('/api/auth/login')
      .send({ email: { $ne: null }, password: { $ne: null } });
    expect(res.status).toBe(400);
  });

  it('logs in with correct credentials and rejects wrong ones with the same message', async () => {
    const { credentials } = await signUp();

    const wrong = await request(app).post('/api/auth/login').send({ email: credentials.email, password: 'WrongPass1' });
    const unknown = await request(app)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.edu', password: 'WrongPass1' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.message).toBe(unknown.body.error.message);

    const ok = await request(app)
      .post('/api/auth/login')
      .send({ email: credentials.email, password: credentials.password });
    expect(ok.status).toBe(200);
    expect(cookieHeader(ok)).toContain('sm_session=');
  });

  it('returns the current user for a valid session and 401 otherwise', async () => {
    const { agent, user } = await signUp();
    const me = await agent.get('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.body.user.id).toBe(user.id);

    const anonymous = await request(app).get('/api/auth/me');
    expect(anonymous.status).toBe(401);

    const tampered = await request(app).get('/api/auth/me').set('Cookie', 'sm_session=not.a.jwt');
    expect(tampered.status).toBe(401);
  });

  it('logout clears the cookie', async () => {
    const { agent } = await signUp();
    const res = await agent.post('/api/auth/logout');
    expect(res.status).toBe(204);
    expect(cookieHeader(res)).toMatch(/sm_session=;/);
    expect((await agent.get('/api/auth/me')).status).toBe(401);
  });

  it('logout-all invalidates sessions issued earlier', async () => {
    const { credentials } = await signUp();
    const deviceA = request.agent(app);
    const deviceB = request.agent(app);
    await deviceA.post('/api/auth/login').send({ email: credentials.email, password: credentials.password });
    await deviceB.post('/api/auth/login').send({ email: credentials.email, password: credentials.password });

    expect((await deviceA.post('/api/auth/logout-all')).status).toBe(204);
    expect((await deviceB.get('/api/auth/me')).status).toBe(401);
  });

  it('blocks state-changing requests from a foreign origin', async () => {
    const res = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://evil.example')
      .send({ email: 'a@example.edu', password: 'Password123' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ORIGIN_NOT_ALLOWED');

    const allowed = await request(app)
      .post('/api/auth/login')
      .set('Origin', ORIGIN)
      .send({ email: 'a@example.edu', password: 'Password123' });
    expect(allowed.status).toBe(401);
  });

  it('returns a JSON error for malformed JSON and unknown routes', async () => {
    const bad = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{"email":');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('INVALID_JSON');

    const missing = await request(app).get('/api/does-not-exist');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('ROUTE_NOT_FOUND');
  });
});
