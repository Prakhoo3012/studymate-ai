import { Types } from 'mongoose';
import {
  AINotConfiguredError,
  AIRateLimitError,
  AIRefusalError,
  AI_KEY_NAME,
  getAI,
  isAIConfigured,
} from '../ai/index.js';
import { buildOutlineMessages, OUTLINE_SYSTEM } from '../ai/prompts.js';
import { outlineSchema } from '../ai/schemas.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { DocumentModel, Lesson, Question, QuizAttempt, Slide, Subject, Subtopic, Topic } from '../models/index.js';
import { enqueue, PermanentJobError } from '../queues/index.js';
import { AppError } from '../utils/AppError.js';

/** Characters of each slide sent to the outline model; shrinks for very large courses. */
function excerptLength(slideCount) {
  if (slideCount <= 200) return 600;
  if (slideCount <= 600) return 300;
  return 150;
}

const normalizeTitle = (title) =>
  title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Ask for the outline to be rebuilt soon; several uploads in a row cause one rebuild. */
export async function requestOutlineBuild(subjectId) {
  const requestedAt = new Date();
  const hasDocuments = await DocumentModel.exists({ subjectId, status: 'COMPLETED' });
  if (!hasDocuments) {
    await clearOutline(subjectId);
    return;
  }
  if (!isAIConfigured()) {
    await Subject.updateOne(
      { _id: subjectId },
      {
        $set: {
          outlineStatus: 'failed',
          outlineError: `Building a course outline needs AI (${AI_KEY_NAME} is not set).`,
          outlineRequestedAt: requestedAt,
        },
      },
    );
    return;
  }
  await Subject.updateOne(
    { _id: subjectId },
    { $set: { outlineStatus: 'pending', outlineError: null, outlineRequestedAt: requestedAt } },
  );
  await enqueue(
    'build-outline',
    { subjectId: subjectId.toString(), requestedAt: requestedAt.toISOString() },
    { delayMs: env.OUTLINE_DEBOUNCE_MS, jobId: `outline:${subjectId}:${requestedAt.getTime()}` },
  );
}

async function clearOutline(subjectId) {
  const topics = await Topic.find({ subjectId }).select('_id').lean();
  await removeTopics(
    subjectId,
    topics.map((t) => t._id),
  );
  await Subject.updateOne(
    { _id: subjectId },
    { $set: { outlineStatus: 'none', outlineError: null, outlineUpdatedAt: new Date() } },
  );
}

/** Delete topics and what hangs off them. Questions are kept but detached. */
async function removeTopics(subjectId, topicIds) {
  if (topicIds.length === 0) return;
  await Promise.all([
    Topic.deleteMany({ subjectId, _id: { $in: topicIds } }),
    Subtopic.deleteMany({ subjectId, topicId: { $in: topicIds } }),
    Lesson.deleteMany({ subjectId, topicId: { $in: topicIds } }),
    Question.updateMany({ subjectId, topicId: { $in: topicIds } }, { $set: { topicId: null } }),
    QuizAttempt.updateMany({ subjectId, topicId: { $in: topicIds } }, { $set: { topicId: null } }),
  ]);
}

export async function buildOutline(subjectId, requestedAt, context) {
  const subject = await Subject.findById(subjectId);
  if (!subject) return;
  // A newer request supersedes this one; its job will do the work.
  if (subject.outlineRequestedAt && subject.outlineRequestedAt.getTime() > new Date(requestedAt).getTime()) return;

  try {
    await Subject.updateOne({ _id: subject._id }, { $set: { outlineStatus: 'building' } });
    const documents = await DocumentModel.find({ subjectId: subject._id, status: 'COMPLETED' })
      .sort({ createdAt: 1 })
      .select('originalName')
      .lean();
    if (documents.length === 0) {
      await clearOutline(subject._id);
      return;
    }
    const docIndex = new Map(documents.map((doc, index) => [doc._id.toString(), index + 1]));
    const slides = await Slide.find({ subjectId: subject._id, documentId: { $in: documents.map((d) => d._id) } })
      .select('documentId slideNumber title text ocrText visualDescription')
      .sort({ documentId: 1, slideNumber: 1 })
      .lean();
    const excerpt = excerptLength(slides.length);
    const keyed = slides
      .map((slide) => {
        const n = docIndex.get(slide.documentId.toString());
        const body = [slide.text, slide.ocrText, slide.visualDescription]
          .filter(Boolean)
          .join(' ')
          .replace(/\s+/g, ' ');
        return {
          key: `D${n}-S${slide.slideNumber}`,
          documentName: documents[n - 1].originalName,
          title: slide.title,
          excerpt: body.slice(0, excerpt),
          ref: { documentId: slide.documentId, slideNumber: slide.slideNumber },
        };
      })
      .filter((slide) => slide.title || slide.excerpt);
    const byKey = new Map(keyed.map((slide) => [slide.key, slide.ref]));
    const resolve = (keys) =>
      [...new Set(keys.map((k) => k.trim().toUpperCase()))].flatMap((k) => (byKey.has(k) ? [byKey.get(k)] : []));

    const result = await getAI().generateStructured({
      task: 'course-outline',
      system: OUTLINE_SYSTEM,
      schema: outlineSchema,
      maxTokens: 32000,
      input: { slides: keyed.map(({ key, title }) => ({ key, title })) },
      messages: buildOutlineMessages(keyed),
    });

    // Skip a late result if another rebuild was requested meanwhile.
    const latest = await Subject.findById(subject._id).select('outlineRequestedAt').lean();
    if (!latest) return;
    if (latest.outlineRequestedAt && latest.outlineRequestedAt.getTime() > new Date(requestedAt).getTime()) return;

    const topics = result.topics.filter((topic) => topic.title.trim()).slice(0, 40);
    if (topics.length === 0) throw new PermanentJobError('The AI could not find topics in this material.');

    // Keep the ids (and generated lessons) of topics whose titles did not change.
    const existing = await Topic.find({ subjectId: subject._id }).select('title').lean();
    const existingByTitle = new Map(existing.map((topic) => [normalizeTitle(topic.title), topic._id]));
    const keptIds = new Set();

    for (const [order, topic] of topics.entries()) {
      const reuse = existingByTitle.get(normalizeTitle(topic.title));
      const topicId = reuse && !keptIds.has(reuse.toString()) ? reuse : new Types.ObjectId();
      keptIds.add(topicId.toString());
      const fields = {
        userId: subject.userId,
        subjectId: subject._id,
        order,
        title: topic.title.trim().slice(0, 300),
        summary: topic.summary.trim(),
        difficulty: topic.difficulty,
        prerequisites: topic.prerequisites
          .map((p) => p.trim())
          .filter(Boolean)
          .slice(0, 10),
        sources: resolve(topic.sources),
      };
      await Topic.updateOne({ _id: topicId }, { $set: fields }, { upsert: true });
      await Subtopic.deleteMany({ topicId });
      await Subtopic.insertMany(
        topic.subtopics
          .filter((sub) => sub.title.trim())
          .slice(0, 12)
          .map((sub, subOrder) => ({
            userId: subject.userId,
            subjectId: subject._id,
            topicId,
            order: subOrder,
            title: sub.title.trim().slice(0, 300),
            summary: sub.summary.trim(),
            sources: resolve(sub.sources),
          })),
      );
    }
    await removeTopics(
      subject._id,
      existing.map((topic) => topic._id).filter((id) => !keptIds.has(id.toString())),
    );
    await Subject.updateOne(
      { _id: subject._id },
      { $set: { outlineStatus: 'ready', outlineError: null, outlineUpdatedAt: new Date() } },
    );
  } catch (error) {
    const permanent =
      error instanceof AIRefusalError ||
      error instanceof AIRateLimitError ||
      error instanceof AINotConfiguredError ||
      error instanceof PermanentJobError;
    if (!permanent && !context.isFinalAttempt) {
      await Subject.updateOne({ _id: subject._id }, { $set: { outlineStatus: 'pending' } });
      throw error;
    }
    logger.error({ err: error, subjectId }, 'Outline build failed');
    await Subject.updateOne(
      { _id: subject._id },
      {
        $set: {
          outlineStatus: 'failed',
          outlineError: permanent ? error.message : 'The course outline could not be built. Try again.',
        },
      },
    );
  }
}

export async function getOutline(userId, subjectId) {
  const subject = await Subject.findOne({ _id: subjectId, userId }).lean();
  if (!subject) throw AppError.notFound('Subject not found.', 'SUBJECT_NOT_FOUND');
  const [topics, subtopics, documents] = await Promise.all([
    Topic.find({ subjectId }).sort({ order: 1 }).lean(),
    Subtopic.find({ subjectId }).sort({ order: 1 }).lean(),
    DocumentModel.find({ subjectId }).select('originalName status').lean(),
  ]);
  return { subject, topics, subtopics, documents };
}

export async function rebuildOutline(userId, subjectId) {
  const subject = await Subject.findOne({ _id: subjectId, userId }).select('outlineStatus').lean();
  if (!subject) throw AppError.notFound('Subject not found.', 'SUBJECT_NOT_FOUND');
  if (!(await DocumentModel.exists({ subjectId, status: 'COMPLETED' }))) {
    throw AppError.badRequest('Upload and process at least one file first.', 'NO_PROCESSED_DOCUMENTS');
  }
  if (!isAIConfigured())
    throw new AppError(503, 'AI_NOT_CONFIGURED', `AI features are not configured on this server (${AI_KEY_NAME}).`);
  await requestOutlineBuild(subjectId);
}
