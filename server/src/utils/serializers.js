import { formatDateOnly } from './dates.js';

// Explicit DTOs: only these fields ever leave the API, so new internal fields
// (hashes, token versions, storage keys) can never leak by accident.

export function serializeUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    preferences: { difficulty: user.preferences?.difficulty ?? 'beginner' },
    createdAt: user.createdAt.toISOString(),
  };
}

export function serializeSemester(semester, extra = {}) {
  return {
    id: semester._id.toString(),
    name: semester.name,
    description: semester.description ?? '',
    startDate: formatDateOnly(semester.startDate),
    endDate: formatDateOnly(semester.endDate),
    isArchived: semester.isArchived,
    ...(extra.subjectCount !== undefined ? { subjectCount: extra.subjectCount } : {}),
    createdAt: semester.createdAt.toISOString(),
    updatedAt: semester.updatedAt.toISOString(),
  };
}

export function serializeSubject(subject, extra = {}) {
  return {
    id: subject._id.toString(),
    semesterId: subject.semesterId.toString(),
    name: subject.name,
    code: subject.code ?? '',
    professor: subject.professor ?? '',
    description: subject.description ?? '',
    color: subject.color,
    outlineStatus: subject.outlineStatus ?? 'none',
    ...(extra.semesterName !== undefined ? { semesterName: extra.semesterName } : {}),
    ...(extra.documentCount !== undefined ? { documentCount: extra.documentCount } : {}),
    createdAt: subject.createdAt.toISOString(),
    updatedAt: subject.updatedAt.toISOString(),
  };
}

export function serializeDocument(document) {
  return {
    id: document._id.toString(),
    subjectId: document.subjectId.toString(),
    originalName: document.originalName,
    kind: document.kind,
    mimeType: document.mimeType,
    sizeBytes: document.sizeBytes,
    status: document.status,
    processingError: document.processingError ?? null,
    pageCount: document.pageCount ?? null,
    stage: document.stage ?? 'queued',
    progress: document.progress ?? 0,
    warnings: document.warnings ?? [],
    processedAt: document.processedAt ? document.processedAt.toISOString() : null,
    createdAt: document.createdAt.toISOString(),
    updatedAt: document.updatedAt.toISOString(),
  };
}

// ─── Phase 3-7 ───────────────────────────────────────────────────────────

export function serializeSources(sources, names) {
  return sources
    .filter((ref) => names.has(ref.documentId.toString()))
    .map((ref) => ({
      documentId: ref.documentId.toString(),
      documentName: names.get(ref.documentId.toString()),
      slideNumber: ref.slideNumber,
    }));
}

export function serializeSlide(slide) {
  const base = `/api/documents/${slide.documentId}/slides/${slide.slideNumber}/images`;
  return {
    id: slide._id.toString(),
    documentId: slide.documentId.toString(),
    slideNumber: slide.slideNumber,
    title: slide.title,
    text: slide.text,
    bullets: slide.bullets.map((b) => ({ text: b.text, level: b.level })),
    notes: slide.notes,
    formulas: slide.formulas,
    tables: slide.tables,
    images: slide.images.map((image, index) => ({ url: `${base}/${index + 1}`, contentType: image.contentType })),
    hasImages: slide.hasImages,
    ocrText: slide.ocrText,
    visualDescription: slide.visualDescription,
    hasDiagram: slide.hasDiagram,
  };
}

export function serializeTopic(topic, subtopics, names) {
  return {
    id: topic._id.toString(),
    order: topic.order,
    title: topic.title,
    summary: topic.summary,
    difficulty: topic.difficulty,
    prerequisites: topic.prerequisites,
    sources: serializeSources(topic.sources, names),
    subtopics: subtopics.map((sub) => ({
      id: sub._id.toString(),
      title: sub.title,
      summary: sub.summary,
      sources: serializeSources(sub.sources, names),
    })),
  };
}

export function serializeLesson(lesson, names) {
  return {
    id: lesson._id.toString(),
    subjectId: lesson.subjectId.toString(),
    mode: lesson.mode,
    slideId: lesson.slideId?.toString() ?? null,
    topicId: lesson.topicId?.toString() ?? null,
    difficulty: lesson.difficulty,
    status: lesson.status,
    error: lesson.error,
    title: lesson.title,
    summary: lesson.summary,
    sections: lesson.sections.map((section) => ({
      kind: section.kind,
      type: section.type,
      heading: section.heading,
      body: section.body,
      sources: serializeSources(section.sources, names),
    })),
    keyTerms: lesson.keyTerms.map((t) => ({ term: t.term, definition: t.definition })),
    followUpQuestions: lesson.followUpQuestions,
    model: lesson.model,
    generatedAt: lesson.generatedAt?.toISOString() ?? null,
    updatedAt: lesson.updatedAt.toISOString(),
  };
}

export function serializeChatSession(session) {
  return {
    id: session._id.toString(),
    subjectId: session.subjectId.toString(),
    title: session.title,
    lastMessageAt: session.lastMessageAt.toISOString(),
    createdAt: session.createdAt.toISOString(),
  };
}

export function serializeChatMessage(message) {
  return {
    id: message._id.toString(),
    role: message.role,
    content: message.content,
    status: message.status,
    citations: message.citations.map((c) => ({
      key: c.key,
      documentId: c.documentId.toString(),
      documentName: c.documentName,
      slideNumber: c.slideNumber,
    })),
    context: {
      documentId: message.context?.documentId?.toString() ?? null,
      slideNumber: message.context?.slideNumber ?? null,
      topicId: message.context?.topicId?.toString() ?? null,
    },
    createdAt: message.createdAt.toISOString(),
  };
}

export function serializeQuizSummary(attempt, topicTitle) {
  return {
    id: attempt._id.toString(),
    subjectId: attempt.subjectId.toString(),
    topicId: attempt.topicId?.toString() ?? null,
    topicTitle: topicTitle ?? null,
    difficulty: attempt.difficulty,
    requestedCount: attempt.requestedCount,
    questionTypes: attempt.questionTypes,
    status: attempt.status,
    error: attempt.error,
    questionCount: attempt.questionIds.length,
    score: attempt.score,
    maxScore: attempt.maxScore,
    submittedAt: attempt.submittedAt?.toISOString() ?? null,
    createdAt: attempt.createdAt.toISOString(),
  };
}

/** Answers and explanations are only revealed once the quiz has been graded. */
export function serializeQuestion(question, reveal, names) {
  const base = {
    id: question._id.toString(),
    type: question.type,
    difficulty: question.difficulty,
    stem: question.stem,
    options: question.options,
    unit: question.numeric?.unit ?? '',
  };
  if (!reveal) return base;
  return {
    ...base,
    correctOptionIndex: question.correctOptionIndex,
    correctBoolean: question.correctBoolean,
    modelAnswer: question.modelAnswer,
    numericAnswer: question.numeric?.answer ?? null,
    tolerancePercent: question.numeric ? +(question.numeric.tolerance * 100).toFixed(2) : null,
    verified: question.numeric?.verified ?? null,
    explanation: question.explanation,
    sources: serializeSources(question.sources, names),
  };
}

export function serializeAnswer(answer) {
  return {
    questionId: answer.questionId.toString(),
    response: answer.response,
    score: answer.score,
    isCorrect: answer.isCorrect,
    feedback: answer.feedback,
  };
}
