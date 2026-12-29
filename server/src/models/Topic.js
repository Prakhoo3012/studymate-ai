import { Schema, model } from 'mongoose';
import { DIFFICULTIES } from './constants.js';

export const sourceRefSchema = new Schema(
  {
    documentId: { type: Schema.Types.ObjectId, ref: 'Document', required: true },
    slideNumber: { type: Number, required: true },
  },
  { _id: false },
);

const topicSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    order: { type: Number, required: true },
    title: { type: String, required: true, maxlength: 300 },
    summary: { type: String, default: '' },
    difficulty: { type: String, enum: DIFFICULTIES, default: 'intermediate' },
    prerequisites: { type: [String], default: [] },
    sources: { type: [sourceRefSchema], default: [] },
  },
  { timestamps: true },
);

topicSchema.index({ subjectId: 1, order: 1 });

export const Topic = model('Topic', topicSchema);

const subtopicSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    topicId: { type: Schema.Types.ObjectId, ref: 'Topic', required: true },
    order: { type: Number, required: true },
    title: { type: String, required: true, maxlength: 300 },
    summary: { type: String, default: '' },
    sources: { type: [sourceRefSchema], default: [] },
  },
  { timestamps: true },
);

subtopicSchema.index({ topicId: 1, order: 1 });
subtopicSchema.index({ subjectId: 1 });

export const Subtopic = model('Subtopic', subtopicSchema);
