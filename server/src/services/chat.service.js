import { Types } from 'mongoose';
import { AIRateLimitError, AIRefusalError, getAI } from '../ai/index.js';
import { buildChatMessages, CHAT_SYSTEM } from '../ai/prompts.js';
import { logger } from '../config/logger.js';
import { ChatMessage, ChatSession, DocumentModel, Slide, Subject, Topic } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { assertAIAvailable } from './lesson.service.js';
import { buildMaterial, slideToText } from './material.js';
import { searchSubject } from './retrieval.service.js';

const HISTORY_MESSAGES = 10;
const HISTORY_CHARS = 4000;

export async function listSessions(userId, subjectId) {
  if (!(await Subject.exists({ _id: subjectId, userId })))
    throw AppError.notFound('Subject not found.', 'SUBJECT_NOT_FOUND');
  return ChatSession.find({ userId, subjectId }).sort({ lastMessageAt: -1 }).limit(50).lean();
}

export async function createSession(userId, subjectId) {
  if (!(await Subject.exists({ _id: subjectId, userId })))
    throw AppError.notFound('Subject not found.', 'SUBJECT_NOT_FOUND');
  return ChatSession.create({ userId, subjectId });
}

export async function getOwnedSession(userId, sessionId) {
  const session = await ChatSession.findOne({ _id: sessionId, userId });
  if (!session) throw AppError.notFound('Conversation not found.', 'CHAT_NOT_FOUND');
  return session;
}

export async function listMessages(userId, sessionId) {
  const session = await getOwnedSession(userId, sessionId);
  const messages = await ChatMessage.find({ sessionId: session._id }).sort({ createdAt: 1 }).limit(500).lean();
  return { session, messages };
}

export async function deleteSession(userId, sessionId) {
  const session = await getOwnedSession(userId, sessionId);
  await ChatMessage.deleteMany({ sessionId: session._id });
  await session.deleteOne();
}

/** Answer a doubt with retrieval over the subject's material, streaming the reply. */
export async function askQuestion(userId, sessionId, input, events, signal) {
  const session = await getOwnedSession(userId, sessionId);
  assertAIAvailable();

  // Focus: the slide (and neighbours) or topic the student is looking at.
  const items = [];
  let focus = null;
  const docIds = [];
  if (input.documentId) {
    const document = await DocumentModel.findOne({ _id: input.documentId, userId, subjectId: session.subjectId })
      .select('originalName')
      .lean();
    if (!document) throw AppError.notFound('Document not found.', 'DOCUMENT_NOT_FOUND');
    if (input.slideNumber) {
      const slides = await Slide.find({
        documentId: document._id,
        slideNumber: { $gte: input.slideNumber - 1, $lte: input.slideNumber + 1 },
      }).sort({ slideNumber: 1 });
      const current = slides.find((s) => s.slideNumber === input.slideNumber);
      if (current)
        focus = `slide ${current.slideNumber}${current.title ? ` (“${current.title}”)` : ''} of “${document.originalName}”`;
      for (const slide of current ? [current, ...slides.filter((s) => s !== current)] : slides) {
        items.push({
          documentId: slide.documentId,
          documentName: document.originalName,
          slideNumber: slide.slideNumber,
          role: slide.slideNumber === input.slideNumber ? 'current slide' : 'neighbouring slide',
          text: slideToText(slide),
        });
      }
    }
  }
  if (input.topicId) {
    const topic = await Topic.findOne({ _id: input.topicId, userId, subjectId: session.subjectId })
      .select('title')
      .lean();
    if (topic) focus = focus ?? `the topic “${topic.title}”`;
  }

  const hits = await searchSubject(userId, session.subjectId, `${input.question}\n${focus ?? ''}`, 6);
  docIds.push(...hits.map((hit) => hit.documentId));
  const names = new Map(
    (
      await DocumentModel.find({ _id: { $in: docIds } })
        .select('originalName')
        .lean()
    ).map((d) => [d._id.toString(), d.originalName]),
  );
  for (const hit of hits) {
    items.push({
      documentId: hit.documentId,
      documentName: names.get(hit.documentId.toString()) ?? 'Course document',
      slideNumber: hit.slideNumbers[0],
      role: 'retrieved',
      text: hit.text,
    });
  }
  const material = buildMaterial(items);

  const history = await ChatMessage.find({ sessionId: session._id, status: 'complete' })
    .sort({ createdAt: -1 })
    .limit(HISTORY_MESSAGES)
    .select('role content')
    .lean();
  history.reverse();
  // The conversation must start with a user turn and alternate roles.
  while (history[0]?.role === 'assistant') history.shift();

  const userMessage = await ChatMessage.create({
    sessionId: session._id,
    userId,
    subjectId: session.subjectId,
    role: 'user',
    content: input.question,
    context: {
      documentId: input.documentId ?? null,
      slideNumber: input.slideNumber ?? null,
      topicId: input.topicId ?? null,
    },
  });
  events.onStart(userMessage.toObject());

  let streamed = '';
  let status = 'complete';
  try {
    streamed = await getAI().streamText(
      {
        task: 'chat',
        system: CHAT_SYSTEM,
        maxTokens: 8000,
        signal,
        input: { question: input.question, keys: [...material.keys.keys()] },
        messages: buildChatMessages({
          material: material.prompt,
          focus,
          history: history.map((m) => ({ role: m.role, content: m.content.slice(0, HISTORY_CHARS) })),
          question: input.question,
        }),
      },
      (text) => {
        streamed += text;
        events.onDelta(text);
      },
    );
  } catch (error) {
    status = 'error';
    if (signal.aborted) {
      streamed = streamed ? `${streamed}\n\n_(Answer stopped.)_` : '_(Answer stopped.)_';
    } else {
      logger.error({ err: error }, 'Chat answer failed');
      const message =
        error instanceof AIRefusalError
          ? 'I can’t help with that request.'
          : error instanceof AIRateLimitError
            ? error.message
            : 'Sorry, something went wrong while answering. Please try again.';
      streamed = streamed ? `${streamed}\n\n_${message}_` : message;
    }
  }

  // Citations: only keys that exist in the material we sent.
  const cited = new Set(
    [...streamed.matchAll(/\[((?:\s*S\d{1,3}\s*[,;]?)+)\]/g)].flatMap((m) => m[1].match(/S\d{1,3}/g) ?? []),
  );
  const citations = [...cited]
    .filter((key) => material.keys.has(key))
    .map((key) => {
      const source = material.keys.get(key);
      return { key, documentId: source.documentId, documentName: source.documentName, slideNumber: source.slideNumber };
    });

  const assistant = await ChatMessage.create({
    sessionId: session._id,
    userId,
    subjectId: session.subjectId,
    role: 'assistant',
    content: streamed || '…',
    citations,
    status,
    context: userMessage.context,
  });
  const isFirst = session.title === 'New conversation';
  await ChatSession.updateOne(
    { _id: session._id },
    {
      $set: {
        lastMessageAt: new Date(),
        ...(isFirst ? { title: input.question.replace(/\s+/g, ' ').slice(0, 80) } : {}),
      },
    },
  );
  return assistant.toObject();
}
