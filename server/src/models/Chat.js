import { Schema, model } from 'mongoose';

const chatSessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    title: { type: String, default: 'New conversation', maxlength: 120 },
    lastMessageAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true },
);

chatSessionSchema.index({ userId: 1, subjectId: 1, lastMessageAt: -1 });

export const ChatSession = model('ChatSession', chatSessionSchema);

const chatMessageSchema = new Schema(
  {
    sessionId: { type: Schema.Types.ObjectId, ref: 'ChatSession', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    role: { type: String, enum: ['user', 'assistant'], required: true },
    content: { type: String, required: true, maxlength: 50_000 },
    citations: {
      type: [
        {
          key: String,
          documentId: { type: Schema.Types.ObjectId, ref: 'Document' },
          documentName: String,
          slideNumber: Number,
          _id: false,
        },
      ],
      default: [],
    },
    context: {
      documentId: { type: Schema.Types.ObjectId, default: null },
      slideNumber: { type: Number, default: null },
      topicId: { type: Schema.Types.ObjectId, default: null },
    },
    status: { type: String, enum: ['complete', 'error'], default: 'complete' },
  },
  { timestamps: true },
);

chatMessageSchema.index({ sessionId: 1, createdAt: 1 });
chatMessageSchema.index({ subjectId: 1 });

export const ChatMessage = model('ChatMessage', chatMessageSchema);
