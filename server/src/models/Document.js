import { Schema, model } from 'mongoose';
import { DOCUMENT_KINDS, DOCUMENT_STATUSES, PROCESSING_STAGES } from './constants.js';

const documentSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    originalName: { type: String, required: true, trim: true, maxlength: 255 },
    kind: { type: String, enum: DOCUMENT_KINDS, required: true },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true, min: 1 },
    sha256: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
    storageKey: { type: String, required: true, unique: true },
    status: { type: String, enum: DOCUMENT_STATUSES, default: 'UPLOADED', index: true },
    processingError: { type: String, default: null },
    pageCount: { type: Number, default: null },
    stage: { type: String, enum: PROCESSING_STAGES, default: 'queued' },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    warnings: { type: [String], default: [] },
    processingStartedAt: { type: Date, default: null },
    processedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// Listing a subject's documents, newest first.
documentSchema.index({ subjectId: 1, createdAt: -1 });
// The same file cannot be uploaded twice into one subject.
documentSchema.index({ subjectId: 1, sha256: 1 }, { unique: true });
// Storage quota sums per user.
documentSchema.index({ userId: 1 });

export const DocumentModel = model('Document', documentSchema);
