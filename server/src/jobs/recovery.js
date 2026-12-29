import { logger } from '../config/logger.js';
import { DocumentModel, Lesson, QuizAttempt } from '../models/index.js';
import { enqueue } from '../queues/index.js';

/**
 * With the in-process queue, work is lost when the API restarts. On startup,
 * queue again anything that was left half-done.
 */
export async function recoverInterruptedWork() {
  const [documents, lessons, quizzes] = await Promise.all([
    DocumentModel.find({ status: { $in: ['QUEUED', 'PROCESSING'] } })
      .select('_id')
      .lean(),
    Lesson.find({ status: { $in: ['PENDING', 'GENERATING'] } })
      .select('_id')
      .lean(),
    QuizAttempt.find({ status: { $in: ['generating', 'grading'] } })
      .select('_id status')
      .lean(),
  ]);
  for (const doc of documents) await enqueue('process-document', { documentId: doc._id.toString() });
  for (const lesson of lessons) await enqueue('generate-lesson', { lessonId: lesson._id.toString() });
  for (const quiz of quizzes) {
    await enqueue(quiz.status === 'grading' ? 'grade-quiz' : 'generate-quiz', { attemptId: quiz._id.toString() });
  }
  const total = documents.length + lessons.length + quizzes.length;
  if (total > 0)
    logger.info(
      { documents: documents.length, lessons: lessons.length, quizzes: quizzes.length },
      'Re-queued interrupted work',
    );
}
