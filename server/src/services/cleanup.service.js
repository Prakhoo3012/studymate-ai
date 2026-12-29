import {
  ChatMessage,
  ChatSession,
  ContentChunk,
  Lesson,
  LessonSource,
  Question,
  QuizAttempt,
  Slide,
  StudentAnswer,
  Subtopic,
  Topic,
} from '../models/index.js';

/** Remove everything learned or generated for these subjects (documents are deleted separately). */
export async function deleteSubjectContent(userId, subjectIds) {
  if (subjectIds.length === 0) return;
  const filter = { userId, subjectId: { $in: subjectIds } };
  const attempts = await QuizAttempt.find(filter).select('_id').lean();
  await Promise.all([
    Slide.deleteMany(filter),
    ContentChunk.deleteMany(filter),
    Topic.deleteMany(filter),
    Subtopic.deleteMany(filter),
    Lesson.deleteMany(filter),
    LessonSource.deleteMany(filter),
    ChatSession.deleteMany(filter),
    ChatMessage.deleteMany(filter),
    Question.deleteMany(filter),
    QuizAttempt.deleteMany(filter),
    StudentAnswer.deleteMany({ userId, attemptId: { $in: attempts.map((a) => a._id) } }),
  ]);
}
