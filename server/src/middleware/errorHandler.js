import mongoose from 'mongoose';
import multer from 'multer';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError } from '../utils/AppError.js';
import { isDuplicateKeyError } from '../utils/mongoErrors.js';

function send(res, error) {
  res.status(error.status).json({
    error: {
      code: error.code,
      message: error.message,
      ...(error.details ? { details: error.details } : {}),
    },
  });
}

export function notFoundHandler(req, _res, next) {
  next(AppError.notFound(`Route ${req.method} ${req.path} does not exist.`, 'ROUTE_NOT_FOUND'));
}

// Express recognizes error handlers by their four parameters.
export function errorHandler(error, req, res, _next) {
  if (error instanceof AppError) return send(res, error);

  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    return send(res, AppError.badRequest(details[0]?.message ?? 'Invalid request.', 'VALIDATION_ERROR', details));
  }

  if (error instanceof mongoose.Error.ValidationError) {
    const details = Object.values(error.errors).map((item) => ({ path: item.path, message: item.message }));
    return send(res, AppError.badRequest(details[0]?.message ?? 'Invalid data.', 'VALIDATION_ERROR', details));
  }

  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return send(res, new AppError(413, 'FILE_TOO_LARGE', `Files can be at most ${env.MAX_UPLOAD_MB} MB.`));
    }
    return send(res, AppError.badRequest('Upload exactly one file, sent in the "file" field.', 'INVALID_UPLOAD'));
  }

  if (error instanceof mongoose.Error.CastError) {
    return send(res, AppError.badRequest(`Invalid value for ${error.path}.`, 'INVALID_VALUE'));
  }

  if (isDuplicateKeyError(error)) {
    return send(res, AppError.conflict('A record with these details already exists.'));
  }

  // body-parser errors carry a `type` and a status.
  const parserError = error;
  if (parserError.type === 'entity.parse.failed') {
    return send(res, AppError.badRequest('Request body is not valid JSON.', 'INVALID_JSON'));
  }
  if (parserError.type === 'entity.too.large') {
    return send(res, new AppError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.'));
  }

  logger.error({ err: error, method: req.method, path: req.path }, 'Unhandled error');
  send(res, new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on our side. Please try again.'));
}
