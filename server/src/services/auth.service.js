import bcrypt from 'bcryptjs';

import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { signSessionToken } from '../utils/jwt.js';
import { isDuplicateKeyError } from '../utils/mongoErrors.js';

// Compared against when the email is unknown, so a failed login takes the
// same time whether or not the account exists.
const DUMMY_HASH = bcrypt.hashSync('studymate-timing-guard', env.BCRYPT_ROUNDS);

const PUBLIC_FIELDS = 'name email role preferences createdAt';

export async function registerUser(input) {
  if (await User.exists({ email: input.email })) {
    throw AppError.conflict('An account with this email already exists.', 'EMAIL_TAKEN');
  }

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);

  try {
    const user = await User.create({
      name: input.name,
      email: input.email,
      passwordHash,
      lastLoginAt: new Date(),
    });
    return { user, token: signSessionToken(user._id.toString(), user.tokenVersion) };
  } catch (error) {
    // Two registrations raced past the exists() check.
    if (isDuplicateKeyError(error)) {
      throw AppError.conflict('An account with this email already exists.', 'EMAIL_TAKEN');
    }
    throw error;
  }
}

export async function loginUser(input) {
  const user = await User.findOne({ email: input.email }).select(`${PUBLIC_FIELDS} +passwordHash +tokenVersion`);

  const valid = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    throw AppError.unauthorized('Incorrect email or password.', 'INVALID_CREDENTIALS');
  }

  user.lastLoginAt = new Date();
  await user.save();

  return { user, token: signSessionToken(user._id.toString(), user.tokenVersion) };
}

/** Invalidate every session issued to the user. */
export async function revokeAllSessions(userId) {
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
}
