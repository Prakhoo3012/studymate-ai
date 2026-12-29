import request from 'supertest';
import { createApp } from '../src/app.js';

export const app = createApp();

export const ORIGIN = 'http://localhost:3000';

let counter = 0;

/** Register a fresh user and return an agent that carries their session cookie. */
export async function signUp(overrides = {}) {
  counter += 1;
  const credentials = {
    name: overrides.name ?? `Student ${counter}`,
    email: overrides.email ?? `student${counter}@example.edu`,
    password: overrides.password ?? 'Password123',
  };
  const agent = request.agent(app);
  const res = await agent.post('/api/auth/register').set('Origin', ORIGIN).send(credentials);
  if (res.status !== 201) throw new Error(`signUp failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, user: res.body.user, credentials };
}

export async function createSemester(agent, body = { name: 'Fall 2026' }) {
  const res = await agent.post('/api/semesters').send(body);
  if (res.status !== 201) throw new Error(`createSemester failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.semester;
}

export async function createSubject(agent, name = 'Physics') {
  const semester = await createSemester(agent, { name: `Sem ${Math.random().toString(36).slice(2, 8)}` });
  const res = await agent.post(`/api/semesters/${semester.id}/subjects`).send({ name });
  if (res.status !== 201) throw new Error(`createSubject failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.subject;
}

export async function uploadFile(agent, subjectId, buffer, filename) {
  const res = await agent.post(`/api/subjects/${subjectId}/documents`).attach('file', buffer, filename);
  if (res.status !== 201) throw new Error(`upload failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.document;
}

/** Collect a Server-Sent Events response into [{event, data}]. */
export function parseSse(text) {
  return text
    .split('\n\n')
    .filter((block) => block.trim())
    .map((block) => {
      const event = /^event: (.*)$/m.exec(block)?.[1] ?? 'message';
      const data = /^data: (.*)$/m.exec(block)?.[1] ?? 'null';
      return { event, data: JSON.parse(data) };
    });
}
