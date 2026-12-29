import { Schema, model } from 'mongoose';
import { DIFFICULTIES } from './constants.js';
import { sourceRefSchema } from './Topic.js';

export const QUESTION_TYPES = ['mcq', 'true_false', 'short_answer', 'numerical'];

const questionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    topicId: { type: Schema.Types.ObjectId, ref: 'Topic', default: null },
    type: { type: String, enum: QUESTION_TYPES, required: true },
    difficulty: { type: String, enum: DIFFICULTIES, required: true },
    stem: { type: String, required: true },
    options: { type: [String], default: [] },
    correctOptionIndex: { type: Number, default: null },
    correctBoolean: { type: Boolean, default: null },
    modelAnswer: { type: String, default: '' },
    numeric: {
      type: new Schema(
        {
          answer: Number,
          unit: String,
          tolerance: Number,
          expression: String,
          verified: Boolean,
        },
        { _id: false },
      ),
      default: null,
    },
    explanation: { type: String, default: '' },
    sources: { type: [sourceRefSchema], default: [] },
  },
  { timestamps: true },
);

questionSchema.index({ subjectId: 1, topicId: 1, difficulty: 1 });

export const Question = model('Question', questionSchema);

export const QUIZ_STATUSES = ['generating', 'ready', 'grading', 'graded', 'failed'];

const quizAttemptSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    topicId: { type: Schema.Types.ObjectId, ref: 'Topic', default: null },
    difficulty: { type: String, enum: DIFFICULTIES, required: true },
    requestedCount: { type: Number, required: true, min: 1, max: 20 },
    questionTypes: { type: [String], enum: QUESTION_TYPES, default: [...QUESTION_TYPES] },
    status: { type: String, enum: QUIZ_STATUSES, default: 'generating' },
    error: { type: String, default: null },
    questionIds: { type: [Schema.Types.ObjectId], ref: 'Question', default: [] },
    score: { type: Number, default: null },
    maxScore: { type: Number, default: null },
    submittedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

quizAttemptSchema.index({ userId: 1, subjectId: 1, createdAt: -1 });

export const QuizAttempt = model('QuizAttempt', quizAttemptSchema);

const studentAnswerSchema = new Schema(
  {
    attemptId: { type: Schema.Types.ObjectId, ref: 'QuizAttempt', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    questionId: { type: Schema.Types.ObjectId, ref: 'Question', required: true },
    response: { type: String, default: '', maxlength: 5000 },
    isCorrect: { type: Boolean, default: false },
    score: { type: Number, default: 0, min: 0, max: 1 },
    feedback: { type: String, default: '' },
  },
  { timestamps: true },
);

studentAnswerSchema.index({ attemptId: 1, questionId: 1 }, { unique: true });

export const StudentAnswer = model('StudentAnswer', studentAnswerSchema);
