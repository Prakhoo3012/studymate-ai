import { Schema, model } from 'mongoose';

export const VECTOR_INDEX_NAME = 'content_chunk_embedding';

const contentChunkSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    documentId: { type: Schema.Types.ObjectId, ref: 'Document', required: true },
    slideNumbers: { type: [Number], default: [] },
    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },
    // Searched through the Atlas Vector Search index; never sent to clients.
    embedding: { type: [Number], default: [], select: false },
    embeddingModel: { type: String, default: '' },
  },
  { timestamps: true },
);

contentChunkSchema.index({ documentId: 1, chunkIndex: 1 }, { unique: true });
contentChunkSchema.index({ subjectId: 1, userId: 1 });

export const ContentChunk = model('ContentChunk', contentChunkSchema);
