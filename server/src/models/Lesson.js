import { Schema, model } from 'mongoose';
import { DIFFICULTIES, GENERATION_STATUSES } from './constants.js';
import { sourceRefSchema } from './Topic.js';

const sectionSchema = new Schema(
  {
    kind: { type: String, enum: ['professor', 'supplementary'], required: true },
    type: { type: String, required: true },
    heading: { type: String, default: '' },
    body: { type: String, default: '' },
    sources: { type: [sourceRefSchema], default: [] },
  },
  { _id: false },
);

const lessonSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    mode: { type: String, enum: ['slide', 'topic'], required: true },
    slideId: { type: Schema.Types.ObjectId, ref: 'Slide', default: null },
    topicId: { type: Schema.Types.ObjectId, ref: 'Topic', default: null },
    difficulty: { type: String, enum: DIFFICULTIES, required: true },
    status: { type: String, enum: GENERATION_STATUSES, default: 'PENDING' },
    error: { type: String, default: null },
    title: { type: String, default: '' },
    summary: { type: String, default: '' },
    sections: { type: [sectionSchema], default: [] },
    keyTerms: { type: [{ term: String, definition: String, _id: false }], default: [] },
    followUpQuestions: { type: [String], default: [] },
    model: { type: String, default: '' },
    promptVersion: { type: Number, default: 1 },
    generatedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// One lesson per target and difficulty; regenerating replaces it.
lessonSchema.index({ userId: 1, mode: 1, slideId: 1, topicId: 1, difficulty: 1 }, { unique: true });
lessonSchema.index({ subjectId: 1 });

export const Lesson = model('Lesson', lessonSchema);

/** Which material a lesson drew on, for citations and cleanup. */

const lessonSourceSchema = new Schema(
  {
    lessonId: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    documentId: { type: Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
    slideNumber: { type: Number, required: true },
    excerpt: { type: String, default: '' },
  },
  { timestamps: true },
);

export const LessonSource = model('LessonSource', lessonSourceSchema);
