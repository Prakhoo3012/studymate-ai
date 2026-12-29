import { create as contentDisposition } from 'content-disposition';

import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import { logger } from '../config/logger.js';
import { getAuth } from '../middleware/auth.js';
import { MAX_UPLOAD_BYTES } from '../middleware/upload.js';
import * as documentService from '../services/document.service.js';
import { AppError } from '../utils/AppError.js';
import { parseObjectId } from '../utils/objectId.js';
import { serializeDocument } from '../utils/serializers.js';

/** Runs before the upload body is read, so files aimed at someone else's subject are never buffered. */
export async function assertSubjectBeforeUpload(req, _res, next) {
  const { userId } = getAuth(req);
  await documentService.assertOwnedSubject(userId, parseObjectId(req.params.subjectId, 'subject id'));
  next();
}

export async function upload(req, res) {
  const { userId } = getAuth(req);
  const subjectId = parseObjectId(req.params.subjectId, 'subject id');
  if (!req.file) throw AppError.badRequest('Choose a file to upload.', 'NO_FILE');
  const document = await documentService.uploadDocument(userId, subjectId, req.file);
  res.status(201).json({ document: serializeDocument(document) });
}

export async function listForSubject(req, res) {
  const { userId } = getAuth(req);
  const subjectId = parseObjectId(req.params.subjectId, 'subject id');
  const [documents, usage] = await Promise.all([
    documentService.listDocuments(userId, subjectId),
    documentService.getStorageUsage(userId),
  ]);
  res.json({ documents: documents.map(serializeDocument), usage, limits: { maxUploadBytes: MAX_UPLOAD_BYTES } });
}

export async function getOne(req, res) {
  const { userId } = getAuth(req);
  const document = await documentService.getOwnedDocument(userId, parseObjectId(req.params.documentId, 'document id'));
  res.json({ document: serializeDocument(document) });
}

const fileQuerySchema = z.object({ download: z.enum(['1', 'true']).optional() });

/** Stream the original file. `?download=1` saves it instead of opening it in the browser. */
export async function file(req, res) {
  const { userId } = getAuth(req);
  const { download } = fileQuerySchema.parse(req.query);
  const { document, object } = await documentService.openDocumentFile(
    userId,
    parseObjectId(req.params.documentId, 'document id'),
  );

  res.setHeader('Content-Type', document.mimeType);
  res.setHeader(
    'Content-Disposition',
    contentDisposition(document.originalName, { type: download ? 'attachment' : 'inline' }),
  );
  res.setHeader('Cache-Control', 'private, no-store');
  if (object.size !== undefined) res.setHeader('Content-Length', String(object.size));

  try {
    await pipeline(object.stream, res);
  } catch (error) {
    // The client going away mid-download is normal; anything else is worth logging.
    if (error.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
      logger.error({ err: error, documentId: document._id.toString() }, 'Failed to stream document');
    }
    res.destroy();
  }
}

export async function remove(req, res) {
  const { userId } = getAuth(req);
  await documentService.deleteDocument(userId, parseObjectId(req.params.documentId, 'document id'));
  res.status(204).end();
}
