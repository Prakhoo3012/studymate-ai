import { afterEach, describe, expect, it } from 'vitest';
import { setFakeHandler } from '../src/ai/fake.js';
import { Question } from '../src/models/index.js';
import { waitForJobs } from '../src/queues/index.js';
import { validateQuestion } from '../src/services/practice.service.js';
import { realPdf } from './fixtures.js';
import { createSubject, signUp, uploadFile } from './helpers.js';

async function readySubject(agent) {
  const subject = await createSubject(agent);
  await uploadFile(
    agent,
    subject.id,
    await realPdf([
      { title: 'Inertia', lines: ['A body resists changes to its motion: this property is inertia'] },
      { title: 'Work', lines: ['Work W = F d when force and displacement are parallel'] },
    ]),
    'week1.pdf',
  );
  await waitForJobs();
  return subject;
}

const numerical = {
  type: 'numerical',
  difficulty: 'intermediate',
  stem: 'Compute',
  options: [],
  correctOptionIndex: -1,
  correctBoolean: null,
  modelAnswer: '',
  unit: 'J',
  tolerancePercent: 1,
  explanation: '',
  sourceKeys: [],
};

afterEach(() => setFakeHandler('questions', null));

describe('question validation', () => {
  it('verifies numerical answers by recomputing them', () => {
    expect(
      validateQuestion({ ...numerical, numericAnswer: 50, numericExpression: '10 * 5' }, ['numerical']),
    ).toMatchObject({ ok: true, numeric: { answer: 50, verified: true, tolerance: 0.01 } });
    expect(
      validateQuestion({ ...numerical, numericAnswer: 55, numericExpression: '10 * 5' }, ['numerical']),
    ).toMatchObject({ ok: false, reason: 'answer does not match working' });
    expect(
      validateQuestion({ ...numerical, numericAnswer: 50, numericExpression: 'F times d' }, ['numerical']),
    ).toMatchObject({ ok: true, numeric: { verified: false } });
    expect(validateQuestion({ ...numerical, numericAnswer: null, numericExpression: '' }, ['numerical'])).toMatchObject(
      { ok: false },
    );
    expect(validateQuestion({ ...numerical, numericAnswer: 50, numericExpression: '' }, ['mcq'])).toMatchObject({
      ok: false,
      reason: 'type not requested',
    });
  });

  it('rejects malformed multiple-choice questions', () => {
    const mcq = { ...numerical, type: 'mcq', numericAnswer: null, numericExpression: '' };
    expect(validateQuestion({ ...mcq, options: ['a', 'b', 'c', 'd'], correctOptionIndex: 4 }, ['mcq'])).toMatchObject({
      ok: false,
    });
    expect(validateQuestion({ ...mcq, options: ['a', 'A', 'c', 'd'], correctOptionIndex: 0 }, ['mcq'])).toMatchObject({
      ok: false,
    });
    expect(validateQuestion({ ...mcq, options: ['a', 'b', 'c', 'd'], correctOptionIndex: 1 }, ['mcq'])).toMatchObject({
      ok: true,
    });
  });
});

describe('quizzes', () => {
  it('generates a quiz in the background, hides answers until graded, then grades every type', async () => {
    const { agent } = await signUp();
    const subject = await readySubject(agent);
    const created = await agent
      .post(`/api/subjects/${subject.id}/quizzes`)
      .send({ difficulty: 'intermediate', count: 4, types: ['mcq', 'true_false', 'numerical', 'short_answer'] });
    expect(created.status).toBe(202);
    expect(created.body.quiz.status).toBe('generating');
    await waitForJobs();

    const quiz = (await agent.get(`/api/quizzes/${created.body.quiz.id}`)).body;
    expect(quiz.quiz.status).toBe('ready');
    expect(quiz.questions).toHaveLength(4);
    for (const q of quiz.questions) {
      expect(q).not.toHaveProperty('correctOptionIndex');
      expect(q).not.toHaveProperty('modelAnswer');
      expect(q).not.toHaveProperty('numericAnswer');
      expect(q).not.toHaveProperty('explanation');
    }
    const byType = Object.fromEntries(quiz.questions.map((q) => [q.type, q.id]));

    const submitted = await agent.post(`/api/quizzes/${created.body.quiz.id}/submit`).send({
      answers: [
        { questionId: byType.mcq, response: '2' }, // correct
        { questionId: byType.true_false, response: 'false' }, // wrong
        { questionId: byType.numerical, response: '10.05 m' }, // within 1%
        { questionId: byType.short_answer, response: 'It is called inertia.' }, // AI-graded
      ],
    });
    expect(submitted.status).toBe(200);
    expect(submitted.body.quiz.status).toBe('grading');
    expect(submitted.body.answers).toEqual([]);

    await waitForJobs();
    const graded = (await agent.get(`/api/quizzes/${created.body.quiz.id}`)).body;
    expect(graded.quiz).toMatchObject({ status: 'graded', score: 3, maxScore: 4 });
    const numericQ = graded.questions.find((q) => q.type === 'numerical');
    expect(numericQ).toMatchObject({ numericAnswer: 10, verified: true, unit: 'm', tolerancePercent: 1 });
    const answers = Object.fromEntries(graded.answers.map((a) => [a.questionId, a]));
    expect(answers[byType.true_false].feedback).toBe('The statement is true.');
    expect(answers[byType.short_answer].score).toBe(1);

    // No second submission.
    expect((await agent.post(`/api/quizzes/${created.body.quiz.id}/submit`).send({ answers: [] })).status).toBe(409);
    const list = (await agent.get(`/api/subjects/${subject.id}/quizzes`)).body.quizzes;
    expect(list[0]).toMatchObject({ id: created.body.quiz.id, score: 3, maxScore: 4 });
  });

  it('drops numerical questions whose answer contradicts their own working', async () => {
    setFakeHandler('questions', () => ({
      questions: [
        { ...numerical, stem: 'Good', numericAnswer: 20, numericExpression: '4*5' },
        { ...numerical, stem: 'Bad arithmetic', numericAnswer: 21, numericExpression: '4*5' },
      ],
    }));
    const { agent } = await signUp();
    const subject = await readySubject(agent);
    const created = await agent
      .post(`/api/subjects/${subject.id}/quizzes`)
      .send({ difficulty: 'beginner', count: 2, types: ['numerical'] });
    await waitForJobs();
    const quiz = (await agent.get(`/api/quizzes/${created.body.quiz.id}`)).body;
    expect(quiz.questions.map((q) => q.stem)).toEqual(['Good']);
    expect(await Question.countDocuments({ stem: 'Bad arithmetic' })).toBe(0);
  });

  it('fails clearly when nothing usable comes back', async () => {
    setFakeHandler('questions', () => ({ questions: [] }));
    const { agent } = await signUp();
    const subject = await readySubject(agent);
    const created = await agent
      .post(`/api/subjects/${subject.id}/quizzes`)
      .send({ difficulty: 'beginner', count: 3, types: ['mcq'] });
    await waitForJobs();
    const quiz = (await agent.get(`/api/quizzes/${created.body.quiz.id}`)).body.quiz;
    expect(quiz.status).toBe('failed');
    expect(quiz.error).toMatch(/No usable questions/);
  });

  it('validates requests and protects other students’ quizzes', async () => {
    const { agent } = await signUp();
    const intruder = await signUp();
    const subject = await readySubject(agent);
    const empty = await createSubject(agent, 'Empty');
    expect(
      (
        await agent
          .post(`/api/subjects/${subject.id}/quizzes`)
          .send({ difficulty: 'beginner', count: 0, types: ['mcq'] })
      ).status,
    ).toBe(400);
    expect(
      (
        await agent
          .post(`/api/subjects/${subject.id}/quizzes`)
          .send({ difficulty: 'beginner', count: 3, types: ['essay'] })
      ).status,
    ).toBe(400);
    expect(
      (await agent.post(`/api/subjects/${empty.id}/quizzes`).send({ difficulty: 'beginner', count: 3, types: ['mcq'] }))
        .body.error.code,
    ).toBe('NO_PROCESSED_DOCUMENTS');
    expect(
      (
        await intruder.agent
          .post(`/api/subjects/${subject.id}/quizzes`)
          .send({ difficulty: 'beginner', count: 3, types: ['mcq'] })
      ).status,
    ).toBe(404);

    const created = await agent
      .post(`/api/subjects/${subject.id}/quizzes`)
      .send({ difficulty: 'beginner', count: 2, types: ['mcq'] });
    await waitForJobs();
    expect((await intruder.agent.get(`/api/quizzes/${created.body.quiz.id}`)).status).toBe(404);
    expect(
      (await intruder.agent.post(`/api/quizzes/${created.body.quiz.id}/submit`).send({ answers: [] })).status,
    ).toBe(404);
  });
});
