import { pipeline } from 'node:stream/promises';
import { Types } from 'mongoose';
import { z } from 'zod';
import { logger } from '../config/logger.js';
import { getAuth } from '../middleware/auth.js';
import { DIFFICULTIES, DocumentModel, QUESTION_TYPES, Slide, Topic } from '../models/index.js';
import * as chatService from '../services/chat.service.js';
import { getOwnedDocument } from '../services/document.service.js';
import * as lessonService from '../services/lesson.service.js';
import * as outlineService from '../services/outline.service.js';
import * as practiceService from '../services/practice.service.js';
import { reprocessDocument } from '../services/processing.service.js';
import { storage, StorageObjectNotFoundError } from '../services/storage/index.js';
import { AppError } from '../utils/AppError.js';
import { parseObjectId } from '../utils/objectId.js';
import {
  serializeAnswer,
  serializeChatMessage,
  serializeChatSession,
  serializeDocument,
  serializeLesson,
  serializeQuestion,
  serializeQuizSummary,
  serializeSlide,
  serializeTopic,
} from '../utils/serializers.js';

const objectId = (label) =>
  z
    .string()
    .refine((value) => Types.ObjectId.isValid(value) && /^[a-f\d]{24}$/i.test(value), `Invalid ${label}`)
    .transform((value) => new Types.ObjectId(value));

async function namesFor(userId, subjectId) {
  const docs = await DocumentModel.find({ userId, subjectId }).select('originalName').lean();
  return new Map(docs.map((doc) => [doc._id.toString(), doc.originalName]));
}

// ─── Documents: slides, images, reprocess ─────────────────────────────────

export async function listSlides(req, res) {
  const { userId } = getAuth(req);
  const document = await getOwnedDocument(userId, parseObjectId(req.params.documentId, 'document id'));
  const slides = await Slide.find({ documentId: document._id }).sort({ slideNumber: 1 }).lean();
  res.json({ document: serializeDocument(document), slides: slides.map(serializeSlide) });
}

const imageParams = z.object({
  slideNumber: z.coerce.number().int().min(1).max(100_000),
  index: z.coerce.number().int().min(1).max(50),
});

export async function slideImage(req, res) {
  const { userId } = getAuth(req);
  const document = await getOwnedDocument(userId, parseObjectId(req.params.documentId, 'document id'));
  const { slideNumber, index } = imageParams.parse(req.params);
  const slide = await Slide.findOne({ documentId: document._id, slideNumber }).select('images').lean();
  const image = slide?.images[index - 1];
  if (!image) throw AppError.notFound('Image not found.', 'IMAGE_NOT_FOUND');
  try {
    const object = await storage.get(image.storageKey);
    res.setHeader('Content-Type', image.contentType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Security-Policy', "default-src 'none'");
    if (object.size !== undefined) res.setHeader('Content-Length', String(object.size));
    await pipeline(object.stream, res);
  } catch (error) {
    if (error instanceof StorageObjectNotFoundError) throw AppError.notFound('Image not found.', 'IMAGE_NOT_FOUND');
    if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE') logger.error({ err: error }, 'Image stream failed');
    res.destroy();
  }
}

export async function reprocess(req, res) {
  const { userId } = getAuth(req);
  const document = await reprocessDocument(userId, parseObjectId(req.params.documentId, 'document id'));
  res.status(202).json({ document: serializeDocument(document) });
}

// ─── Outline ──────────────────────────────────────────────────────────────

export async function getOutline(req, res) {
  const { userId } = getAuth(req);
  const { subject, topics, subtopics, documents } = await outlineService.getOutline(
    userId,
    parseObjectId(req.params.subjectId, 'subject id'),
  );
  const names = new Map(documents.map((doc) => [doc._id.toString(), doc.originalName]));
  res.json({
    outline: {
      status: subject.outlineStatus ?? 'none',
      error: subject.outlineError ?? null,
      updatedAt: subject.outlineUpdatedAt?.toISOString() ?? null,
      topics: topics.map((topic) =>
        serializeTopic(
          topic,
          subtopics.filter((sub) => sub.topicId.equals(topic._id)),
          names,
        ),
      ),
    },
    documents: documents.map((doc) => ({ id: doc._id.toString(), originalName: doc.originalName, status: doc.status })),
  });
}

export async function rebuildOutline(req, res) {
  const { userId } = getAuth(req);
  await outlineService.rebuildOutline(userId, parseObjectId(req.params.subjectId, 'subject id'));
  res.status(202).json({ ok: true });
}

// ─── Lessons ──────────────────────────────────────────────────────────────

const lessonRequestSchema = z.discriminatedUnion('mode', [
  z.strictObject({
    mode: z.literal('slide'),
    slideId: objectId('slide id'),
    difficulty: z.enum(DIFFICULTIES),
    regenerate: z.boolean().optional(),
  }),
  z.strictObject({
    mode: z.literal('topic'),
    topicId: objectId('topic id'),
    difficulty: z.enum(DIFFICULTIES),
    regenerate: z.boolean().optional(),
  }),
]);

export async function requestLesson(req, res) {
  const { userId } = getAuth(req);
  const body = lessonRequestSchema.parse(req.body);
  const lesson = await lessonService.requestLesson(
    userId,
    body.mode === 'slide' ? { mode: 'slide', slideId: body.slideId } : { mode: 'topic', topicId: body.topicId },
    body.difficulty,
    body.regenerate ?? false,
  );
  const names = await namesFor(userId, lesson.subjectId);
  res.status(lesson.status === 'READY' ? 200 : 202).json({ lesson: serializeLesson(lesson.toObject(), names) });
}

const lessonLookupSchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('slide'), slideId: objectId('slide id'), difficulty: z.enum(DIFFICULTIES) }),
  z.object({ mode: z.literal('topic'), topicId: objectId('topic id'), difficulty: z.enum(DIFFICULTIES) }),
]);

export async function findLesson(req, res) {
  const { userId } = getAuth(req);
  const query = lessonLookupSchema.parse(req.query);
  const lesson = await lessonService.findLesson(
    userId,
    query.mode === 'slide' ? { mode: 'slide', slideId: query.slideId } : { mode: 'topic', topicId: query.topicId },
    query.difficulty,
  );
  res.json({ lesson: lesson ? serializeLesson(lesson, await namesFor(userId, lesson.subjectId)) : null });
}

export async function getLesson(req, res) {
  const { userId } = getAuth(req);
  const lesson = await lessonService.getLesson(userId, parseObjectId(req.params.lessonId, 'lesson id'));
  res.json({ lesson: serializeLesson(lesson, await namesFor(userId, lesson.subjectId)) });
}

// ─── Chat ─────────────────────────────────────────────────────────────────

export async function listChats(req, res) {
  const { userId } = getAuth(req);
  const sessions = await chatService.listSessions(userId, parseObjectId(req.params.subjectId, 'subject id'));
  res.json({ sessions: sessions.map(serializeChatSession) });
}

export async function createChat(req, res) {
  const { userId } = getAuth(req);
  const session = await chatService.createSession(userId, parseObjectId(req.params.subjectId, 'subject id'));
  res.status(201).json({ session: serializeChatSession(session) });
}

export async function getChat(req, res) {
  const { userId } = getAuth(req);
  const { session, messages } = await chatService.listMessages(
    userId,
    parseObjectId(req.params.sessionId, 'conversation id'),
  );
  res.json({ session: serializeChatSession(session), messages: messages.map(serializeChatMessage) });
}

export async function deleteChat(req, res) {
  const { userId } = getAuth(req);
  await chatService.deleteSession(userId, parseObjectId(req.params.sessionId, 'conversation id'));
  res.status(204).end();
}

const askSchema = z.strictObject({
  question: z.string().trim().min(1, 'Type a question.').max(4000, 'Keep questions under 4000 characters.'),
  documentId: objectId('document id').optional(),
  slideNumber: z.number().int().min(1).max(100_000).optional(),
  topicId: objectId('topic id').optional(),
});

/**
 * Answer a question as a Server-Sent Events stream:
 * start (the saved question) → delta (text pieces) → done (the saved answer).
 * Errors before the stream starts are normal JSON errors.
 */
export async function ask(req, res) {
  const { userId } = getAuth(req);
  const sessionId = parseObjectId(req.params.sessionId, 'conversation id');
  const body = askSchema.parse(req.body);

  const abort = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) abort.abort();
  });
  const send = (event, data) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  let started = false;

  try {
    const answer = await chatService.askQuestion(
      userId,
      sessionId,
      body,
      {
        onStart(userMessage) {
          started = true;
          res.status(200);
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache, no-transform');
          res.setHeader('X-Accel-Buffering', 'no');
          res.flushHeaders();
          send('start', { message: serializeChatMessage(userMessage) });
        },
        onDelta(text) {
          send('delta', { text });
        },
      },
      abort.signal,
    );
    send('done', { message: serializeChatMessage(answer) });
    res.end();
  } catch (error) {
    if (!started) throw error;
    logger.error({ err: error }, 'Chat stream failed');
    send('error', { message: 'Something went wrong while answering.' });
    res.end();
  }
}

// ─── Practice ─────────────────────────────────────────────────────────────

const createQuizSchema = z.strictObject({
  topicId: objectId('topic id').optional(),
  difficulty: z.enum(DIFFICULTIES),
  count: z.number().int().min(1).max(20),
  types: z.array(z.enum(QUESTION_TYPES)).min(1).max(4),
});

export async function createQuiz(req, res) {
  const { userId } = getAuth(req);
  const subjectId = parseObjectId(req.params.subjectId, 'subject id');
  const body = createQuizSchema.parse(req.body);
  const attempt = await practiceService.createQuiz(userId, { subjectId, ...body });
  res.status(202).json({ quiz: serializeQuizSummary(attempt.toObject()) });
}

export async function listQuizzes(req, res) {
  const { userId } = getAuth(req);
  const attempts = await practiceService.listQuizzes(userId, parseObjectId(req.params.subjectId, 'subject id'));
  const topics = await Topic.find({ _id: { $in: attempts.flatMap((a) => (a.topicId ? [a.topicId] : [])) } })
    .select('title')
    .lean();
  const titles = new Map(topics.map((t) => [t._id.toString(), t.title]));
  res.json({
    quizzes: attempts.map((a) => serializeQuizSummary(a, a.topicId ? titles.get(a.topicId.toString()) : null)),
  });
}

async function quizResponse(userId, data) {
  const { attempt, questions, answers } = data;
  const reveal = attempt.status === 'graded';
  const names = await namesFor(userId, attempt.subjectId);
  const topic = attempt.topicId ? await Topic.findById(attempt.topicId).select('title').lean() : null;
  return {
    quiz: serializeQuizSummary(attempt, topic?.title ?? null),
    questions: questions.map((q) => serializeQuestion(q, reveal, names)),
    answers: reveal ? answers.map(serializeAnswer) : [],
  };
}

export async function getQuiz(req, res) {
  const { userId } = getAuth(req);
  const data = await practiceService.getQuiz(userId, parseObjectId(req.params.quizId, 'quiz id'));
  res.json(await quizResponse(userId, data));
}

const submitSchema = z.strictObject({
  answers: z.array(z.strictObject({ questionId: objectId('question id'), response: z.string().max(5000) })).max(30),
});

export async function submitQuiz(req, res) {
  const { userId } = getAuth(req);
  const body = submitSchema.parse(req.body);
  const data = await practiceService.submitQuiz(userId, parseObjectId(req.params.quizId, 'quiz id'), body.answers);
  res.json(await quizResponse(userId, data));
}
