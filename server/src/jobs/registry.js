/** Dispatch a job to its handler. Handlers are imported lazily to avoid import cycles. */
export async function runJob(name, data, context) {
  switch (name) {
    case 'process-document': {
      const { processDocument } = await import('../services/processing.service.js');
      return processDocument(data.documentId, context);
    }
    case 'build-outline': {
      const { buildOutline } = await import('../services/outline.service.js');
      const payload = data;
      return buildOutline(payload.subjectId, payload.requestedAt, context);
    }
    case 'generate-lesson': {
      const { generateLesson } = await import('../services/lesson.service.js');
      return generateLesson(data.lessonId, context);
    }
    case 'generate-quiz': {
      const { generateQuiz } = await import('../services/practice.service.js');
      return generateQuiz(data.attemptId, context);
    }
    case 'grade-quiz': {
      const { gradeQuiz } = await import('../services/practice.service.js');
      return gradeQuiz(data.attemptId, context);
    }
    default:
      throw new Error(`Unknown job ${String(name)}`);
  }
}
