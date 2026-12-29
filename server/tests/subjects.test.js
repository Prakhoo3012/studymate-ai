import { describe, expect, it } from 'vitest';
import { createSemester, signUp } from './helpers.js';

describe('subjects', () => {
  it('creates, lists, reads, updates and deletes a subject', async () => {
    const { agent } = await signUp();
    const semester = await createSemester(agent);

    const created = await agent.post(`/api/semesters/${semester.id}/subjects`).send({
      name: 'Signals and Systems',
      code: 'EE-301',
      professor: 'Dr. Rao',
      color: '#38BDF8',
    });
    expect(created.status).toBe(201);
    expect(created.body.subject).toMatchObject({
      name: 'Signals and Systems',
      code: 'EE-301',
      professor: 'Dr. Rao',
      color: '#38bdf8',
      semesterId: semester.id,
    });
    const id = created.body.subject.id;

    const list = await agent.get(`/api/semesters/${semester.id}/subjects`);
    expect(list.body.subjects).toHaveLength(1);

    const one = await agent.get(`/api/subjects/${id}`);
    expect(one.body.subject.semesterName).toBe(semester.name);
    expect(one.body.semester.id).toBe(semester.id);

    const updated = await agent.patch(`/api/subjects/${id}`).send({ professor: 'Prof. Iyer' });
    expect(updated.body.subject.professor).toBe('Prof. Iyer');

    const semesterView = await agent.get(`/api/semesters/${semester.id}`);
    expect(semesterView.body.semester.subjectCount).toBe(1);

    const removed = await agent.delete(`/api/subjects/${id}`);
    expect(removed.status).toBe(200);
    expect(removed.body).toEqual({ deletedDocuments: 0 });
    expect((await agent.get(`/api/subjects/${id}`)).status).toBe(404);
  });

  it('rejects duplicate subject names within a semester only', async () => {
    const { agent } = await signUp();
    const a = await createSemester(agent, { name: 'A' });
    const b = await createSemester(agent, { name: 'B' });
    await agent.post(`/api/semesters/${a.id}/subjects`).send({ name: 'Maths' });

    const dup = await agent.post(`/api/semesters/${a.id}/subjects`).send({ name: 'MATHS' });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('SUBJECT_NAME_TAKEN');

    expect((await agent.post(`/api/semesters/${b.id}/subjects`).send({ name: 'Maths' })).status).toBe(201);
  });

  it('moves a subject between semesters the user owns', async () => {
    const { agent } = await signUp();
    const a = await createSemester(agent, { name: 'A' });
    const b = await createSemester(agent, { name: 'B' });
    const subject = (await agent.post(`/api/semesters/${a.id}/subjects`).send({ name: 'Maths' })).body.subject;

    const moved = await agent.patch(`/api/subjects/${subject.id}`).send({ semesterId: b.id });
    expect(moved.status).toBe(200);
    expect(moved.body.subject.semesterId).toBe(b.id);
  });

  it("cannot create in, read, move into, or delete another user's resources", async () => {
    const owner = await signUp();
    const intruder = await signUp();
    const ownerSemester = await createSemester(owner.agent);
    const intruderSemester = await createSemester(intruder.agent);
    const subject = (await owner.agent.post(`/api/semesters/${ownerSemester.id}/subjects`).send({ name: 'Maths' })).body
      .subject;

    expect((await intruder.agent.post(`/api/semesters/${ownerSemester.id}/subjects`).send({ name: 'X' })).status).toBe(
      404,
    );
    expect((await intruder.agent.get(`/api/semesters/${ownerSemester.id}/subjects`)).status).toBe(404);
    expect((await intruder.agent.get(`/api/subjects/${subject.id}`)).status).toBe(404);
    expect((await intruder.agent.patch(`/api/subjects/${subject.id}`).send({ name: 'Y' })).status).toBe(404);
    expect((await intruder.agent.delete(`/api/subjects/${subject.id}`)).status).toBe(404);

    // The owner cannot move their subject into someone else's semester either.
    const move = await owner.agent.patch(`/api/subjects/${subject.id}`).send({ semesterId: intruderSemester.id });
    expect(move.status).toBe(404);
  });

  it('validates subject input', async () => {
    const { agent } = await signUp();
    const semester = await createSemester(agent);
    const res = await agent.post(`/api/semesters/${semester.id}/subjects`).send({ name: '', color: 'blue' });
    expect(res.status).toBe(400);
    const paths = res.body.error.details.map((d) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['name', 'color']));
  });
});

describe('dashboard', () => {
  it('summarizes only the current user’s data', async () => {
    const { agent } = await signUp();
    const other = await signUp();
    const semester = await createSemester(agent, { name: 'Fall' });
    const archived = await createSemester(agent, { name: 'Old' });
    await agent.patch(`/api/semesters/${archived.id}`).send({ isArchived: true });
    await agent.post(`/api/semesters/${semester.id}/subjects`).send({ name: 'Maths' });
    await createSemester(other.agent, { name: 'Not mine' });

    const res = await agent.get('/api/dashboard');
    expect(res.status).toBe(200);
    expect(res.body.stats).toEqual({ semesters: 2, activeSemesters: 1, subjects: 1, documents: 0 });
    expect(res.body.recentSubjects).toHaveLength(1);
    expect(res.body.recentSubjects[0]).toMatchObject({ name: 'Maths', semesterName: 'Fall' });
  });
});
