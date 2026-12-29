import multer from 'multer';
import { env } from '../config/env.js';
import { isAllowedExtension, sanitizeFilename, unsupportedTypeError } from '../utils/fileValidation.js';

export const MAX_UPLOAD_BYTES = Math.floor(env.MAX_UPLOAD_MB * 1024 * 1024);

/**
 * Accept exactly one file in the `file` field, held in memory (bounded by
 * MAX_UPLOAD_MB) so its bytes can be inspected and hashed before anything is
 * stored. The extension is checked up front so obviously wrong files are
 * rejected before their body is read.
 */
const upload = multer({
  storage: multer.memoryStorage(),
  defParamCharset: 'utf8',
  limits: { fileSize: MAX_UPLOAD_BYTES, files: 1, fields: 5, parts: 6 },
  fileFilter: (_req, file, callback) => {
    const name = sanitizeFilename(file.originalname);
    if (isAllowedExtension(name)) callback(null, true);
    else callback(unsupportedTypeError(name));
  },
});

export const uploadSingleDocument = upload.single('file');
