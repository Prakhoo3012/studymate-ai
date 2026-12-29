import { Types } from 'mongoose';
import { AppError } from './AppError.js';

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

/** Parse a route parameter into an ObjectId, rejecting anything malformed. */
export function parseObjectId(value, label = 'id') {
  if (typeof value !== 'string' || !OBJECT_ID_PATTERN.test(value)) {
    throw AppError.badRequest(`Invalid ${label}.`, 'INVALID_ID');
  }
  return new Types.ObjectId(value);
}
