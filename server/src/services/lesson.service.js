import { Types } from 'mongoose';
import {
  AINotConfiguredError,
  AIRateLimitError,
  AIRefusalError,
  AI_KEY_NAME,
  getAI,
  isAIConfigured,
} from '../ai/index.js';
import { buildLessonMessages, SLIDE_LESSON_SYSTEM, TOPIC_LESSON_SYSTEM } from '../ai/prompts.js';
import { lessonSchema } from '../ai/schemas.js';
import { logger } from '../config/logger.js';
import { DocumentModel, Lesson, LessonSource, Slide, Subtopic, Topic } from '../models/index.js';
import { enqueue, PermanentJobError } from '../queues/index.js';
import { AppError } from '../utils/AppError.js';
import { buildMaterial, resolveKeys, slideToText } from './material.js';
import { searchSubject } from './retrieval.service.js';
import { storage } from './storage/index.js';
import { PDFDocument } from 'pdf-lib';

const PROMPT_VERSION = 1;
const STALE_GENERATION_MS = 10 * 60 * 1000;
const MAX_TOPIC_SLIDES = 60;

export function assertAIAvailable() {
  if (!isAIConfigured()) {
    throw new AppError(503, 'AI_NOT_CONFIGURED', `AI teaching is not configured on this server yet (${AI_KEY_NAME}).`);
  }
}

/** Find or start the lesson for a slide/topic at a difficulty. Generation happens in the background. */
export async function requestLesson(userId, target, difficulty, regenerate = false) {
  let subjectId;
  if (target.mode === 'slide') {
    const slide = await Slide.findOne({ _id: target.slideId, userId }).select('subjectId').lean();
    if (!slide) throw AppError.notFound('Slide not found.', 'SLIDE_NOT_FOUND');
    subjectId = slide.subjectId;
  } else {
    const topic = await Topic.findOne({ _id: target.topicId, userId }).select('subjectId').lean();
    if (!topic) throw AppError.notFound('Topic not found.', 'TOPIC_NOT_FOUND');
    subjectId = topic.subjectId;
  }

  const key = {
    userId,
    mode: target.mode,
    slideId: target.mode === 'slide' ? target.slideId : null,
    topicId: target.mode === 'topic' ? target.topicId : null,
    difficulty,
  };
  let lesson = await Lesson.findOne(key);
  if (lesson?.status === 'READY' && !regenerate) return lesson;
  const busy = lesson && (lesson.status === 'PENDING' || lesson.status === 'GENERATING');
  if (busy && Date.now() - lesson.updatedAt.getTime() < STALE_GENERATION_MS) return lesson;

  assertAIAvailable();
  if (lesson) {
    lesson.status = 'PENDING';
    lesson.error = null;
    await lesson.save();
  } else {
    try {
      lesson = await Lesson.create({ ...key, subjectId, status: 'PENDING' });
    } catch {
      // Created concurrently by another request.
      const existing = await Lesson.findOne(key);
      if (!existing) throw new Error('Could not create lesson');
      return existing;
    }
  }
  await enqueue(
    'generate-lesson',
    { lessonId: lesson._id.toString() },
    { jobId: `lesson:${lesson._id}:${lesson.updatedAt.getTime()}` },
  );
  return lesson;
}

/** The stored lesson for a target, if any. Never starts generation. */
export async function findLesson(userId, target, difficulty) {
  return Lesson.findOne({
    userId,
    mode: target.mode,
    slideId: target.mode === 'slide' ? target.slideId : null,
    topicId: target.mode === 'topic' ? target.topicId : null,
    difficulty,
  }).lean();
}

export async function getLesson(userId, lessonId) {
  const lesson = await Lesson.findOne({ _id: lessonId, userId }).lean();
  if (!lesson) throw AppError.notFound('Lesson not found.', 'LESSON_NOT_FOUND');
  return lesson;
}

async function documentNames(ids) {
  const docs = await DocumentModel.find({ _id: { $in: ids } })
    .select('originalName')
    .lean();
  return new Map(docs.map((doc) => [doc._id.toString(), doc.originalName]));
}

function slideItem(slide, names, role) {
  return {
    documentId: slide.documentId,
    documentName: names.get(slide.documentId.toString()) ?? 'Course document',
    slideNumber: slide.slideNumber,
    role,
    text: slideToText(slide),
  };
}

/** Show the model the page/images itself when the slide has a diagram. */
async function visualAttachments(slide) {
  if (!slide.hasDiagram) return [];
  try {
    const document = await DocumentModel.findById(slide.documentId).select('kind storageKey').lean();
    if (!document) return [];
    const read = async (key) => {
      const parts = [];
      for await (const part of (await storage.get(key)).stream) parts.push(Buffer.from(part));
      return Buffer.concat(parts);
    };
    if (document.kind === 'pdf') {
      const source = await PDFDocument.load(await read(document.storageKey), { updateMetadata: false });
      const single = await PDFDocument.create();
      const [page] = await single.copyPages(source, [slide.slideNumber - 1]);
      single.addPage(page);
      return [{ type: 'pdf', data: Buffer.from(await single.save()).toString('base64') }];
    }
    const images = slide.images.filter((image) => image.sizeBytes >= 4000 && image.sizeBytes <= 3_700_000).slice(0, 2);
    return Promise.all(
      images.map(async (image) => ({
        type: 'image',
        mediaType: image.contentType,
        data: (await read(image.storageKey)).toString('base64'),
      })),
    );
  } catch (err) {
    logger.warn({ err, slideId: slide._id.toString() }, 'Could not attach slide visuals');
    return [];
  }
}

async function slideLessonInput(lesson) {
  const slide = await Slide.findOne({ _id: lesson.slideId, userId: lesson.userId });
  if (!slide) throw new PermanentJobError('The slide for this lesson no longer exists.');
  const neighbours = await Slide.find({
    documentId: slide.documentId,
    slideNumber: { $in: [slide.slideNumber - 1, slide.slideNumber + 1] },
  }).sort({ slideNumber: 1 });

  // Related material from elsewhere in the course (RAG).
  const query = `${slide.title}\n${slide.text}`.slice(0, 1000);
  const hits = query.trim() ? await searchSubject(lesson.userId, lesson.subjectId, query, 4) : [];

  const names = await documentNames([slide.documentId, ...hits.map((hit) => hit.documentId)]);
  const items = [
    slideItem(slide, names, 'current slide'),
    ...neighbours.map((n) => slideItem(n, names, n.slideNumber < slide.slideNumber ? 'previous slide' : 'next slide')),
    ...hits
      .filter(
        (hit) => !(hit.documentId.equals(slide.documentId) && Math.abs(hit.slideNumbers[0] - slide.slideNumber) <= 1),
      )
      .map((hit) => ({
        documentId: hit.documentId,
        documentName: names.get(hit.documentId.toString()) ?? 'Course document',
        slideNumber: hit.slideNumbers[0],
        role: 'related material',
        text: hit.text,
      })),
  ];
  const material = buildMaterial(items);
  const documentName = names.get(slide.documentId.toString()) ?? 'the course document';
  return {
    material,
    system: SLIDE_LESSON_SYSTEM,
    task: 'slide-lesson',
    maxTokens: 16000,
    title: slide.title || `Slide ${slide.slideNumber}`,
    attachments: await visualAttachments(slide),
    instruction: `Teach the slide marked role="current slide" (slide ${slide.slideNumber} of “${documentName}”).`,
  };
}

async function topicLessonInput(lesson) {
  const topic = await Topic.findOne({ _id: lesson.topicId, userId: lesson.userId }).lean();
  if (!topic) throw new PermanentJobError('The topic for this lesson no longer exists.');
  const subtopics = await Subtopic.find({ topicId: topic._id }).sort({ order: 1 }).lean();

  const refs = [...topic.sources, ...subtopics.flatMap((sub) => sub.sources)];
  const unique = [...new Map(refs.map((ref) => [`${ref.documentId}:${ref.slideNumber}`, ref])).values()].slice(
    0,
    MAX_TOPIC_SLIDES,
  );
  const slides = unique.length
    ? await Slide.find({
        userId: lesson.userId,
        $or: unique.map((ref) => ({ documentId: ref.documentId, slideNumber: ref.slideNumber })),
      })
    : [];
  slides.sort(
    (a, b) => a.documentId.toString().localeCompare(b.documentId.toString()) || a.slideNumber - b.slideNumber,
  );

  const hits =
    slides.length < 4
      ? await searchSubject(lesson.userId, lesson.subjectId, `${topic.title}\n${topic.summary}`, 6)
      : [];
  const names = await documentNames([...slides.map((s) => s.documentId), ...hits.map((h) => h.documentId)]);
  const items = [
    ...slides.map((slide) => slideItem(slide, names, 'topic slide')),
    ...hits.map((hit) => ({
      documentId: hit.documentId,
      documentName: names.get(hit.documentId.toString()) ?? 'Course document',
      slideNumber: hit.slideNumbers[0],
      role: 'related material',
      text: hit.text,
    })),
  ];
  const outline = subtopics
    .map((sub, i) => `${i + 1}. ${sub.title}${sub.summary ? ` — ${sub.summary}` : ''}`)
    .join('\n');
  return {
    material: buildMaterial(items),
    system: TOPIC_LESSON_SYSTEM,
    task: 'topic-lesson',
    maxTokens: 32000,
    title: topic.title,
    attachments: [],
    instruction: `Teach the topic “${topic.title}”.${topic.summary ? ` Summary: ${topic.summary}` : ''}${outline ? `\nSubtopics, in order:\n${outline}` : ''}${topic.prerequisites.length ? `\nPrerequisites: ${topic.prerequisites.join(', ')}` : ''}`,
  };
}

export async function generateLesson(lessonId, context) {
  const lesson = await Lesson.findById(lessonId);
  if (!lesson || lesson.status === 'READY') return;
  try {
    lesson.status = 'GENERATING';
    await lesson.save();

    const input = lesson.mode === 'slide' ? await slideLessonInput(lesson) : await topicLessonInput(lesson);
    if (input.material.sources.length === 0) {
      throw new PermanentJobError('There is no readable content to teach from here.');
    }
    const ai = getAI();
    const result = await ai.generateStructured({
      task: input.task,
      system: input.system,
      schema: lessonSchema,
      maxTokens: input.maxTokens,
      input: { title: input.title },
      messages: buildLessonMessages({
        material: input.material.prompt,
        difficulty: lesson.difficulty,
        instruction: input.instruction,
        attachments: input.attachments,
      }),
    });

    const sections = result.sections
      .filter((section) => section.body.trim())
      .map((section) => {
        const sources = resolveKeys(input.material, section.sourceKeys);
        return {
          // A section claiming to come from the professor must cite the material.
          kind: section.kind === 'professor' && sources.length === 0 ? 'supplementary' : section.kind,
          type: section.type,
          heading: section.heading.trim(),
          body: section.body.trim(),
          sources,
        };
      });
    if (sections.length === 0) throw new Error('The lesson came back empty.');

    // The lesson may have been deleted meanwhile (e.g. the slide's file was removed).
    const updated = await Lesson.findOneAndUpdate(
      { _id: lesson._id },
      {
        $set: {
          status: 'READY',
          error: null,
          title: result.title.trim() || input.title,
          summary: result.summary.trim(),
          sections,
          keyTerms: result.keyTerms.filter((t) => t.term.trim()).slice(0, 20),
          followUpQuestions: result.followUpQuestions.filter((q) => q.trim()).slice(0, 6),
          model: ai.model,
          promptVersion: PROMPT_VERSION,
          generatedAt: new Date(),
        },
      },
      { returnDocument: 'after' },
    );
    if (!updated) return;

    const used = new Set(sections.flatMap((s) => s.sources.map((ref) => `${ref.documentId}:${ref.slideNumber}`)));
    await LessonSource.deleteMany({ lessonId: lesson._id });
    await LessonSource.insertMany(
      [...input.material.keys.values()]
        .filter((source) => used.has(`${source.documentId}:${source.slideNumber}`))
        .map((source) => ({
          lessonId: lesson._id,
          userId: lesson.userId,
          subjectId: lesson.subjectId,
          documentId: source.documentId,
          slideNumber: source.slideNumber,
          excerpt: source.text.slice(0, 300),
        })),
    );
  } catch (error) {
    const permanent =
      error instanceof AIRefusalError ||
      error instanceof AIRateLimitError ||
      error instanceof AINotConfiguredError ||
      error instanceof PermanentJobError;
    if (!permanent && !context.isFinalAttempt) {
      await Lesson.updateOne({ _id: lesson._id }, { $set: { status: 'PENDING' } });
      throw error;
    }
    logger.error({ err: error, lessonId }, 'Lesson generation failed');
    await Lesson.updateOne(
      { _id: lesson._id },
      {
        $set: {
          status: 'FAILED',
          error: permanent ? error.message : 'The lesson could not be generated. Please try again.',
        },
      },
    );
  }
}
