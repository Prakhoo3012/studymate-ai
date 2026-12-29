import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { app, createSemester, signUp } from './helpers.js';

describe('semesters', () => {
  it('requires authentication', async () => {
    expect((await request(app).get('/api/semesters')).status).toBe(401);
    expect((await request(app).post('/api/semesters').send({ name: 'X' })).status).toBe(401);
  });

  it('creates, lists, reads, updates and deletes a semester', async () => {
    const { agent } = await signUp();

    const created = await agent
      .post('/api/semesters')
      .send({ name: 'Fall 2026', description: 'Third year', startDate: '2026-08-15', endDate: '2026-12-20' });
    expect(created.status).toBe(201);
    expect(created.body.semester).toMatchObject({
      name: 'Fall 2026',
      startDate: '2026-08-15',
      endDate: '2026-12-20',
      isArchived: false,
      subjectCount: 0,
    });
    const id = created.body.semester.id;

    const list = await agent.get('/api/semesters');
    expect(list.body.semesters).toHaveLength(1);

    const one = await agent.get(`/api/semesters/${id}`);
    expect(one.body.semester.name).toBe('Fall 2026');

    const updated = await agent.patch(`/api/semesters/${id}`).send({ name: 'Autumn 2026', endDate: null });
    expect(updated.status).toBe(200);
    expect(updated.body.semester).toMatchObject({ name: 'Autumn 2026', endDate: null });

    const removed = await agent.delete(`/api/semesters/${id}`);
    expect(removed.status).toBe(200);
    expect((await agent.get(`/api/semesters/${id}`)).status).toBe(404);
  });

  it('rejects duplicate names case-insensitively, per user', async () => {
    const first = await signUp();
    const second = await signUp();
    await createSemester(first.agent, { name: 'Spring 2027' });

    const dup = await first.agent.post('/api/semesters').send({ name: 'spring 2027' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('SEMESTER_NAME_TAKEN');

    // Another user may use the same name.
    expect((await second.agent.post('/api/semesters').send({ name: 'Spring 2027' })).status).toBe(201);
  });

  it('validates date order on create and on partial update', async () => {
    const { agent } = await signUp();
    const bad = await agent
      .post('/api/semesters')
      .send({ name: 'Bad', startDate: '2026-12-01', endDate: '2026-01-01' });
    expect(bad.status).toBe(400);

    const semester = await createSemester(agent, { name: 'Good', startDate: '2026-08-01' });
    const badUpdate = await agent.patch(`/api/semesters/${semester.id}`).send({ endDate: '2026-07-01' });
    expect(badUpdate.status).toBe(400);
    expect(badUpdate.body.error.details[0].path).toBe('endDate');
  });

  it('hides archived semesters unless asked', async () => {
    const { agent } = await signUp();
    const semester = await createSemester(agent, { name: 'Old' });
    await createSemester(agent, { name: 'Current' });
    await agent.patch(`/api/semesters/${semester.id}`).send({ isArchived: true });

    expect((await agent.get('/api/semesters')).body.semesters.map((s) => s.name)).toEqual(['Current']);
    expect((await agent.get('/api/semesters?includeArchived=true')).body.semesters).toHaveLength(2);
  });

  it("never exposes or modifies another user's semester", async () => {
    const owner = await signUp();
    const intruder = await signUp();
    const semester = await createSemester(owner.agent);

    expect((await intruder.agent.get(`/api/semesters/${semester.id}`)).status).toBe(404);
    expect((await intruder.agent.patch(`/api/semesters/${semester.id}`).send({ name: 'Hacked' })).status).toBe(404);
    expect((await intruder.agent.delete(`/api/semesters/${semester.id}`)).status).toBe(404);
    expect((await intruder.agent.get('/api/semesters')).body.semesters).toHaveLength(0);

    expect((await owner.agent.get(`/api/semesters/${semester.id}`)).body.semester.name).toBe(semester.name);
  });

  it('rejects malformed ids and empty updates', async () => {
    const { agent } = await signUp();
    expect((await agent.get('/api/semesters/not-an-id')).status).toBe(400);
    const semester = await createSemester(agent);
    expect((await agent.patch(`/api/semesters/${semester.id}`).send({})).status).toBe(400);
  });

  it('deleting a semester deletes its subjects', async () => {
    const { agent } = await signUp();
    const semester = await createSemester(agent);
    const subject = await agent.post(`/api/semesters/${semester.id}/subjects`).send({ name: 'Physics' });
    await agent.post(`/api/semesters/${semester.id}/subjects`).send({ name: 'Chemistry' });

    const removed = await agent.delete(`/api/semesters/${semester.id}`);
    expect(removed.body).toEqual({ deletedSubjects: 2, deletedDocuments: 0 });
    expect((await agent.get(`/api/subjects/${subject.body.subject.id}`)).status).toBe(404);
  });
});
