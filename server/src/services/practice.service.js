import { Types } from 'mongoose';
import { AINotConfiguredError, AIRateLimitError, AIRefusalError, getAI } from '../ai/index.js';
import { buildGradingMessages, buildQuestionsMessages, GRADING_SYSTEM, QUESTIONS_SYSTEM } from '../ai/prompts.js';
import { gradingSchema, questionsSchema } from '../ai/schemas.js';
import { logger } from '../config/logger.js';
import {
  DocumentModel,
  Question,
  QuizAttempt,
  Slide,
  StudentAnswer,
  Subject,
  Subtopic,
  Topic,
} from '../models/index.js';
import { enqueue, PermanentJobError } from '../queues/index.js';
import { AppError } from '../utils/AppError.js';
import { evaluateExpression, parseNumericResponse, withinTolerance } from '../utils/mathEval.js';
import { assertAIAvailable } from './lesson.service.js';
import { buildMaterial, resolveKeys, slideToText } from './material.js';

const MAX_MATERIAL_SLIDES = 40;

export async function createQuiz(userId, input) {
  if (!(await Subject.exists({ _id: input.subjectId, userId })))
    throw AppError.notFound('Subject not found.', 'SUBJECT_NOT_FOUND');
  if (input.topicId && !(await Topic.exists({ _id: input.topicId, userId, subjectId: input.subjectId }))) {
    throw AppError.notFound('Topic not found.', 'TOPIC_NOT_FOUND');
  }
  if (!(await DocumentModel.exists({ subjectId: input.subjectId, status: 'COMPLETED' }))) {
    throw AppError.badRequest('Upload and process at least one file before practising.', 'NO_PROCESSED_DOCUMENTS');
  }
  assertAIAvailable();
  const attempt = await QuizAttempt.create({
    userId,
    subjectId: input.subjectId,
    topicId: input.topicId ?? null,
    difficulty: input.difficulty,
    requestedCount: input.count,
    questionTypes: [...new Set(input.types)],
    status: 'generating',
  });
  await enqueue('generate-quiz', { attemptId: attempt._id.toString() });
  return attempt;
}

/** Pick the slides to write questions from: the topic's slides, or a spread across the subject. */
async function quizSlides(attempt) {
  if (attempt.topicId) {
    const [topic, subtopics] = await Promise.all([
      Topic.findById(attempt.topicId).lean(),
      Subtopic.find({ topicId: attempt.topicId }).lean(),
    ]);
    const refs = [...(topic?.sources ?? []), ...subtopics.flatMap((s) => s.sources)];
    if (refs.length) {
      return Slide.find({
        userId: attempt.userId,
        $or: refs.slice(0, MAX_MATERIAL_SLIDES).map((r) => ({ documentId: r.documentId, slideNumber: r.slideNumber })),
      }).lean();
    }
  }
  const documents = await DocumentModel.find({ subjectId: attempt.subjectId, status: 'COMPLETED' })
    .select('_id')
    .lean();
  const all = await Slide.find({ subjectId: attempt.subjectId, documentId: { $in: documents.map((d) => d._id) } })
    .sort({ documentId: 1, slideNumber: 1 })
    .lean();
  const content = all.filter((slide) => slideToText(slide).length > 80);
  // A random, evenly spread sample so repeated quizzes cover different slides.
  const pool = content.length ? content : all;
  if (pool.length <= MAX_MATERIAL_SLIDES) return pool;
  const step = pool.length / MAX_MATERIAL_SLIDES;
  const offset = Math.random() * step;
  return Array.from({ length: MAX_MATERIAL_SLIDES }, (_v, i) => pool[Math.floor(offset + i * step)]).filter(Boolean);
}

/** Check a generated question is well-formed; numerical answers are recomputed by the server. */
export function validateQuestion(q, allowed) {
  if (!allowed.includes(q.type)) return { ok: false, reason: 'type not requested' };
  if (!q.stem.trim()) return { ok: false, reason: 'empty stem' };
  switch (q.type) {
    case 'mcq': {
      const options = q.options.map((o) => o.trim()).filter(Boolean);
      if (options.length < 2 || options.length > 6) return { ok: false, reason: 'bad options' };
      if (new Set(options.map((o) => o.toLowerCase())).size !== options.length)
        return { ok: false, reason: 'duplicate options' };
      if (
        !Number.isInteger(q.correctOptionIndex) ||
        q.correctOptionIndex < 0 ||
        q.correctOptionIndex >= options.length
      ) {
        return { ok: false, reason: 'bad answer index' };
      }
      return { ok: true, numeric: null, options, correctOptionIndex: q.correctOptionIndex };
    }
    case 'true_false':
      return q.correctBoolean === null
        ? { ok: false, reason: 'no answer' }
        : { ok: true, numeric: null, options: [], correctOptionIndex: null };
    case 'short_answer':
      return q.modelAnswer.trim()
        ? { ok: true, numeric: null, options: [], correctOptionIndex: null }
        : { ok: false, reason: 'no model answer' };
    case 'numerical': {
      if (q.numericAnswer === null || !Number.isFinite(q.numericAnswer))
        return { ok: false, reason: 'no numeric answer' };
      const tolerance = Math.min(Math.max(q.tolerancePercent || 1, 0.1), 10) / 100;
      let verified = false;
      if (q.numericExpression.trim()) {
        let computed = null;
        try {
          computed = evaluateExpression(q.numericExpression);
        } catch {
          computed = null; // unparseable: keep, but unverified
        }
        if (computed !== null) {
          // The model's arithmetic disagrees with its own working: discard the question.
          if (!withinTolerance(computed, q.numericAnswer, Math.min(tolerance, 0.005)))
            return { ok: false, reason: 'answer does not match working' };
          verified = true;
        }
      }
      return {
        ok: true,
        numeric: {
          answer: q.numericAnswer,
          unit: q.unit.trim(),
          tolerance,
          expression: q.numericExpression.trim(),
          verified,
        },
        options: [],
        correctOptionIndex: null,
      };
    }
  }
}

export async function generateQuiz(attemptId, context) {
  const attempt = await QuizAttempt.findById(attemptId);
  if (!attempt || attempt.status !== 'generating') return;
  try {
    const slides = await quizSlides(attempt);
    if (slides.length === 0) throw new PermanentJobError('There is no processed material to write questions from.');
    const names = new Map(
      (
        await DocumentModel.find({ _id: { $in: slides.map((s) => s.documentId) } })
          .select('originalName')
          .lean()
      ).map((d) => [d._id.toString(), d.originalName]),
    );
    const material = buildMaterial(
      slides.map((slide) => ({
        documentId: slide.documentId,
        documentName: names.get(slide.documentId.toString()) ?? 'Course document',
        slideNumber: slide.slideNumber,
        text: slideToText(slide),
      })),
    );
    const previous = await Question.find({
      subjectId: attempt.subjectId,
      ...(attempt.topicId ? { topicId: attempt.topicId } : {}),
    })
      .sort({ createdAt: -1 })
      .limit(30)
      .select('stem')
      .lean();

    // Ask for a few extra so invalid ones can be dropped.
    const ask = Math.min(attempt.requestedCount + 2, 22);
    const result = await getAI().generateStructured({
      task: 'questions',
      system: QUESTIONS_SYSTEM,
      schema: questionsSchema,
      maxTokens: 24000,
      input: { count: ask, difficulty: attempt.difficulty, types: attempt.questionTypes },
      messages: buildQuestionsMessages({
        material: material.prompt,
        difficulty: attempt.difficulty,
        count: ask,
        types: attempt.questionTypes,
        avoid: previous.map((q) => q.stem),
      }),
    });

    const accepted = [];
    for (const draft of result.questions) {
      const check = validateQuestion(draft, attempt.questionTypes);
      if (!check.ok) {
        logger.info({ reason: check.reason, type: draft.type }, 'Dropped generated question');
        continue;
      }
      accepted.push({
        userId: attempt.userId,
        subjectId: attempt.subjectId,
        topicId: attempt.topicId,
        type: draft.type,
        difficulty: attempt.difficulty,
        stem: draft.stem.trim(),
        options: check.options,
        correctOptionIndex: check.correctOptionIndex,
        correctBoolean: draft.type === 'true_false' ? draft.correctBoolean : null,
        modelAnswer: draft.modelAnswer.trim(),
        numeric: check.numeric,
        explanation: draft.explanation.trim(),
        sources: resolveKeys(material, draft.sourceKeys),
      });
      if (accepted.length >= attempt.requestedCount) break;
    }
    if (accepted.length === 0) throw new PermanentJobError('No usable questions could be generated. Please try again.');

    const questions = await Question.insertMany(accepted);
    await QuizAttempt.updateOne(
      { _id: attempt._id },
      { $set: { status: 'ready', questionIds: questions.map((q) => q._id), maxScore: questions.length } },
    );
  } catch (error) {
    const permanent =
      error instanceof AIRefusalError ||
      error instanceof AIRateLimitError ||
      error instanceof AINotConfiguredError ||
      error instanceof PermanentJobError;
    if (!permanent && !context.isFinalAttempt) throw error;
    logger.error({ err: error, attemptId }, 'Quiz generation failed');
    await QuizAttempt.updateOne(
      { _id: attempt._id },
      {
        $set: {
          status: 'failed',
          error: permanent ? error.message : 'The quiz could not be generated. Please try again.',
        },
      },
    );
  }
}

export async function getOwnedAttempt(userId, attemptId) {
  const attempt = await QuizAttempt.findOne({ _id: attemptId, userId });
  if (!attempt) throw AppError.notFound('Quiz not found.', 'QUIZ_NOT_FOUND');
  return attempt;
}

export async function getQuiz(userId, attemptId) {
  const attempt = await getOwnedAttempt(userId, attemptId);
  const questions = await Question.find({ _id: { $in: attempt.questionIds } }).lean();
  const order = new Map(attempt.questionIds.map((id, i) => [id.toString(), i]));
  questions.sort((a, b) => order.get(a._id.toString()) - order.get(b._id.toString()));
  const answers = await StudentAnswer.find({ attemptId: attempt._id }).lean();
  return { attempt: attempt.toObject(), questions, answers };
}

export async function listQuizzes(userId, subjectId) {
  if (!(await Subject.exists({ _id: subjectId, userId })))
    throw AppError.notFound('Subject not found.', 'SUBJECT_NOT_FOUND');
  return QuizAttempt.find({ userId, subjectId }).sort({ createdAt: -1 }).limit(50).lean();
}

/** Grade what can be graded exactly; short answers are left for the AI grader. */
export function gradeObjective(question, response) {
  const trimmed = response.trim();
  if (question.type === 'short_answer') return trimmed ? null : { score: 0, feedback: 'No answer given.' };
  if (!trimmed) return { score: 0, feedback: 'No answer given.' };
  switch (question.type) {
    case 'mcq': {
      const correct = Number(trimmed) === question.correctOptionIndex;
      return {
        score: correct ? 1 : 0,
        feedback: correct
          ? 'Correct.'
          : `The correct answer is “${question.options[question.correctOptionIndex ?? 0]}”.`,
      };
    }
    case 'true_false': {
      const value = trimmed.toLowerCase() === 'true';
      const correct = value === question.correctBoolean;
      return {
        score: correct ? 1 : 0,
        feedback: correct ? 'Correct.' : `The statement is ${question.correctBoolean ? 'true' : 'false'}.`,
      };
    }
    case 'numerical': {
      const numeric = question.numeric;
      const value = parseNumericResponse(trimmed);
      const unit = numeric.unit ? ` ${numeric.unit}` : '';
      if (value === null)
        return { score: 0, feedback: `That isn't a number I could read. The answer is ${numeric.answer}${unit}.` };
      const correct = withinTolerance(value, numeric.answer, numeric.tolerance);
      return {
        score: correct ? 1 : 0,
        feedback: correct
          ? 'Correct.'
          : `Not quite: the answer is ${numeric.answer}${unit} (accepted within ±${+(numeric.tolerance * 100).toFixed(2)}%).`,
      };
    }
    default:
      return null;
  }
}

export async function submitQuiz(userId, attemptId, responses) {
  const attempt = await getOwnedAttempt(userId, attemptId);
  if (attempt.status !== 'ready') {
    throw AppError.conflict(
      attempt.status === 'generating' ? 'The quiz is still being prepared.' : 'This quiz has already been submitted.',
      'QUIZ_NOT_OPEN',
    );
  }
  const questions = await Question.find({ _id: { $in: attempt.questionIds } }).lean();
  const byId = new Map(responses.map((r) => [r.questionId.toString(), r.response]));

  // Claim the attempt so a double submit cannot grade twice.
  const claimed = await QuizAttempt.updateOne(
    { _id: attempt._id, status: 'ready' },
    { $set: { status: 'grading', submittedAt: new Date() } },
  );
  if (claimed.modifiedCount === 0) throw AppError.conflict('This quiz has already been submitted.', 'QUIZ_NOT_OPEN');

  let needsAI = false;
  await StudentAnswer.insertMany(
    questions.map((question) => {
      const response = (byId.get(question._id.toString()) ?? '').slice(0, 5000);
      const graded = gradeObjective(question, response);
      if (!graded) needsAI = true;
      return {
        attemptId: attempt._id,
        userId,
        questionId: question._id,
        response,
        score: graded?.score ?? 0,
        isCorrect: (graded?.score ?? 0) >= 1,
        feedback: graded?.feedback ?? '',
      };
    }),
  );

  if (needsAI) {
    await enqueue('grade-quiz', { attemptId: attempt._id.toString() });
  } else {
    await finishGrading(attempt._id);
  }
  return getQuiz(userId, attempt._id);
}

async function finishGrading(attemptId) {
  const answers = await StudentAnswer.find({ attemptId }).select('score').lean();
  await QuizAttempt.updateOne(
    { _id: attemptId },
    { $set: { status: 'graded', score: answers.reduce((sum, a) => sum + a.score, 0), maxScore: answers.length } },
  );
}

const words = (text) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);

/** Fallback when the AI grader is unavailable: overlap with the model answer's key words. */
function overlapScore(response, modelAnswer) {
  const expected = words(modelAnswer);
  if (expected.size === 0) return 0;
  const given = words(response);
  const overlap = [...expected].filter((w) => given.has(w)).length / expected.size;
  return overlap >= 0.6 ? 1 : overlap >= 0.3 ? 0.5 : 0;
}

export async function gradeQuiz(attemptId, context) {
  const attempt = await QuizAttempt.findById(attemptId);
  if (!attempt || attempt.status !== 'grading') return;
  const answers = await StudentAnswer.find({ attemptId: attempt._id });
  const questions = new Map(
    (await Question.find({ _id: { $in: answers.map((a) => a.questionId) } }).lean()).map((q) => [q._id.toString(), q]),
  );
  const pending = answers.filter(
    (a) => questions.get(a.questionId.toString())?.type === 'short_answer' && a.response.trim(),
  );

  try {
    if (pending.length) {
      const result = await getAI().generateStructured({
        task: 'grade-short-answers',
        system: GRADING_SYSTEM,
        schema: gradingSchema,
        maxTokens: 8000,
        input: {
          answers: pending.map((a) => ({
            answerId: a._id.toString(),
            response: a.response,
            modelAnswer: questions.get(a.questionId.toString()).modelAnswer,
          })),
        },
        messages: buildGradingMessages(
          pending.map((a) => {
            const q = questions.get(a.questionId.toString());
            return { answerId: a._id.toString(), question: q.stem, modelAnswer: q.modelAnswer, response: a.response };
          }),
        ),
      });
      const grades = new Map(result.grades.map((g) => [g.answerId, g]));
      for (const answer of pending) {
        const grade = grades.get(answer._id.toString());
        const score = grade
          ? Math.min(1, Math.max(0, Math.round(grade.score * 2) / 2))
          : overlapScore(answer.response, questions.get(answer.questionId.toString()).modelAnswer);
        answer.score = score;
        answer.isCorrect = score >= 1;
        answer.feedback = grade?.feedback.trim() || 'Compare your answer with the model answer.';
        await answer.save();
      }
    }
  } catch (error) {
    if (!(error instanceof AIRefusalError || error instanceof AIRateLimitError) && !context.isFinalAttempt) throw error;
    logger.error({ err: error, attemptId }, 'AI grading failed; using keyword grading');
    for (const answer of pending) {
      const score = overlapScore(answer.response, questions.get(answer.questionId.toString()).modelAnswer);
      answer.score = score;
      answer.isCorrect = score >= 1;
      answer.feedback =
        'Graded automatically by comparing key words with the model answer (the AI grader was unavailable).';
      await answer.save();
    }
  }
  await finishGrading(attempt._id);
}
