import { createHash } from 'node:crypto';
import { Types } from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { DocumentModel, Subject } from '../models/index.js';
import { AppError } from '../utils/AppError.js';
import { DOCUMENT_TYPES, validateDocumentUpload } from '../utils/fileValidation.js';
import { isDuplicateKeyError } from '../utils/mongoErrors.js';
import { requestOutlineBuild } from './outline.service.js';
import { clearDerivedContent, queueDocumentProcessing } from './processing.service.js';
import { storage, StorageObjectNotFoundError } from './storage/index.js';

export const STORAGE_QUOTA_BYTES = Math.floor(env.USER_STORAGE_QUOTA_MB * 1024 * 1024);

function formatMb(bytes) {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

/** 404 unless the subject exists and belongs to the user. */
export async function assertOwnedSubject(userId, subjectId) {
  const subject = await Subject.findOne({ _id: subjectId, userId }).select('_id').lean();
  if (!subject) throw AppError.notFound('Subject not found.', 'SUBJECT_NOT_FOUND');
  return subject;
}

export async function getOwnedDocument(userId, documentId) {
  const document = await DocumentModel.findOne({ _id: documentId, userId });
  if (!document) throw AppError.notFound('Document not found.', 'DOCUMENT_NOT_FOUND');
  return document;
}

export async function getStorageUsage(userId) {
  const [row] = await DocumentModel.aggregate([
    { $match: { userId } },
    { $group: { _id: null, total: { $sum: '$sizeBytes' } } },
  ]);
  return { usedBytes: row?.total ?? 0, quotaBytes: STORAGE_QUOTA_BYTES };
}

export async function uploadDocument(userId, subjectId, file) {
  await assertOwnedSubject(userId, subjectId);
  const { originalName, kind, mimeType } = validateDocumentUpload(file);
  const sha256 = createHash('sha256').update(file.buffer).digest('hex');

  const existing = await DocumentModel.findOne({ subjectId, sha256 }).select('originalName').lean();
  if (existing) {
    throw AppError.conflict(
      `This file is already in this subject as “${existing.originalName}”.`,
      'DUPLICATE_DOCUMENT',
    );
  }

  const { usedBytes } = await getStorageUsage(userId);
  if (usedBytes + file.size > STORAGE_QUOTA_BYTES) {
    throw new AppError(
      413,
      'STORAGE_QUOTA_EXCEEDED',
      `This upload would exceed your ${formatMb(STORAGE_QUOTA_BYTES)} storage limit ` +
        `(${formatMb(usedBytes)} used). Delete some files to make room.`,
    );
  }

  // The storage key is built only from server-generated ids.
  const documentId = new Types.ObjectId();
  const storageKey = `users/${userId}/subjects/${subjectId}/documents/${documentId}${DOCUMENT_TYPES[kind].extension}`;

  await storage.put(storageKey, file.buffer, mimeType);
  let created;
  try {
    created = await DocumentModel.create({
      _id: documentId,
      userId,
      subjectId,
      originalName,
      kind,
      mimeType,
      sizeBytes: file.size,
      sha256,
      storageKey,
    });
  } catch (error) {
    // Don't leave an orphaned file behind if the record could not be saved.
    await storage.delete(storageKey).catch((err) => logger.error({ err, storageKey }, 'Failed to clean up file'));
    if (isDuplicateKeyError(error)) {
      throw AppError.conflict('This file was just uploaded to this subject.', 'DUPLICATE_DOCUMENT');
    }
    throw error;
  }
  // Extraction runs in the background worker, never inside this request.
  return queueDocumentProcessing(created._id);
}

export async function listDocuments(userId, subjectId) {
  await assertOwnedSubject(userId, subjectId);
  return DocumentModel.find({ userId, subjectId }).sort({ createdAt: -1 }).lean();
}

/** Open the stored file for streaming to the client. */
export async function openDocumentFile(userId, documentId) {
  const document = await getOwnedDocument(userId, documentId);
  try {
    const object = await storage.get(document.storageKey);
    return { document, object };
  } catch (error) {
    if (error instanceof StorageObjectNotFoundError) {
      logger.error({ documentId: document._id.toString() }, 'Stored file missing for document');
      throw AppError.notFound('The stored file for this document could not be found.', 'FILE_MISSING');
    }
    throw error;
  }
}

/**
 * Delete documents and their files. Records go first: if removing a file then
 * fails, the result is an invisible orphan file (logged for cleanup) rather
 * than a visible document whose file is gone.
 */
export async function deleteDocumentsWhere(filter) {
  const documents = await DocumentModel.find(filter).select('storageKey userId subjectId').lean();
  if (documents.length === 0) return 0;
  await DocumentModel.deleteMany({ _id: { $in: documents.map((doc) => doc._id) }, userId: filter.userId });
  // A job still running for one of these stops at its next checkpoint.
  for (const doc of documents) await clearDerivedContent(doc);

  const results = await Promise.allSettled(documents.map((doc) => storage.delete(doc.storageKey)));
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
      logger.error({ err: result.reason, storageKey: documents[index]?.storageKey }, 'Orphaned file: delete failed');
    }
  });
  return documents.length;
}

export async function deleteDocument(userId, documentId) {
  const document = await getOwnedDocument(userId, documentId);
  await deleteDocumentsWhere({ userId, _id: document._id });
  await requestOutlineBuild(document.subjectId);
}

/** Document counts per subject, for subject cards. */
export async function countDocumentsBySubject(userId, subjectIds) {
  if (subjectIds.length === 0) return new Map();
  const rows = await DocumentModel.aggregate([
    { $match: { userId, subjectId: { $in: subjectIds } } },
    { $group: { _id: '$subjectId', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [row._id.toString(), row.count]));
}
