import { Schema, model } from 'mongoose';
import { CASE_INSENSITIVE, OUTLINE_STATUSES } from './constants.js';

export const SUBJECT_COLOR_PATTERN = /^#[0-9a-f]{6}$/i;

const subjectSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    semesterId: { type: Schema.Types.ObjectId, ref: 'Semester', required: true, index: true },
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    code: { type: String, trim: true, maxlength: 20, default: '' },
    professor: { type: String, trim: true, maxlength: 100, default: '' },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    color: { type: String, match: SUBJECT_COLOR_PATTERN, default: '#0ea5e9' },
    outlineStatus: { type: String, enum: OUTLINE_STATUSES, default: 'none' },
    outlineError: { type: String, default: null },
    outlineRequestedAt: { type: Date, default: null },
    outlineUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

subjectSchema.index({ semesterId: 1, name: 1 }, { unique: true, collation: CASE_INSENSITIVE });
subjectSchema.index({ userId: 1, updatedAt: -1 });

export const Subject = model('Subject', subjectSchema);
