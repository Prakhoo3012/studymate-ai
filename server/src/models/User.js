import { Schema, model } from 'mongoose';
import { DIFFICULTIES, USER_ROLES } from './constants.js';

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 1, maxlength: 80 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      unique: true,
    },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, default: 'student' },
    // Bumped to invalidate every outstanding session ("sign out everywhere").
    tokenVersion: { type: Number, default: 0, select: false },
    preferences: {
      difficulty: { type: String, enum: DIFFICULTIES, default: 'beginner' },
    },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const User = model('User', userSchema);
