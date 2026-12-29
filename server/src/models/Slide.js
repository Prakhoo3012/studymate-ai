import { Schema, model } from 'mongoose';

const slideSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    documentId: { type: Schema.Types.ObjectId, ref: 'Document', required: true },
    slideNumber: { type: Number, required: true, min: 1 },
    title: { type: String, default: '' },
    text: { type: String, default: '' },
    bullets: { type: [{ text: String, level: Number, _id: false }], default: [] },
    notes: { type: String, default: '' },
    formulas: { type: [String], default: [] },
    tables: { type: [String], default: [] },
    images: {
      type: [{ storageKey: String, contentType: String, sizeBytes: Number, _id: false }],
      default: [],
    },
    hasImages: { type: Boolean, default: false },
    ocrText: { type: String, default: '' },
    visualDescription: { type: String, default: '' },
    hasDiagram: { type: Boolean, default: false },
  },
  { timestamps: true },
);

slideSchema.index({ documentId: 1, slideNumber: 1 }, { unique: true });
slideSchema.index({ subjectId: 1 });

export const Slide = model('Slide', slideSchema);
