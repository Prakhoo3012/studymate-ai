import path from 'node:path';

import { AppError } from './AppError.js';

export const DOCUMENT_TYPES = {
  pdf: { extension: '.pdf', mimeType: 'application/pdf', label: 'PDF' },
  pptx: {
    extension: '.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    label: 'PowerPoint',
  },
};

const ALLOWED_EXTENSIONS = new Set(Object.values(DOCUMENT_TYPES).map((type) => type.extension));

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/**
 * Identify a file by its bytes, not its name.
 * - PDF: `%PDF-` within the first 1 KB (the spec tolerates leading junk).
 * - PPTX: a ZIP archive whose entry names include the PresentationML parts.
 *   ZIP entry names are stored uncompressed, so a byte search is reliable.
 */
export function detectDocumentKind(buffer) {
  if (buffer.subarray(0, 1024).includes('%PDF-')) return 'pdf';
  if (buffer.subarray(0, 4).equals(ZIP_SIGNATURE)) {
    return buffer.includes('[Content_Types].xml') && buffer.includes('ppt/presentation.xml') ? 'pptx' : null;
  }
  if (buffer.subarray(0, 8).equals(OLE_SIGNATURE)) return 'legacy-office';
  return null;
}

/** Keep a filename for display: no path parts, no control characters, bounded length. */
export function sanitizeFilename(raw) {
  const base = raw.split(/[\\/]/).pop() ?? '';
  // eslint-disable-next-line no-control-regex
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned === '.' || cleaned === '..') return 'document';
  if (cleaned.length <= 200) return cleaned;
  const extension = path.extname(cleaned).slice(0, 10);
  return cleaned.slice(0, 200 - extension.length) + extension;
}

export function extensionOf(filename) {
  return path.extname(filename).toLowerCase();
}

/** True when the extension is one we accept (checked before the body is buffered). */
export function isAllowedExtension(filename) {
  return ALLOWED_EXTENSIONS.has(extensionOf(filename));
}

const UNSUPPORTED_MESSAGE = 'Only PDF (.pdf) and PowerPoint (.pptx) files can be uploaded.';
const LEGACY_PPT_MESSAGE =
  'Older PowerPoint (.ppt) files are not supported. Open the file in PowerPoint and save it as .pptx or PDF, then upload that.';

export function unsupportedTypeError(filename) {
  return new AppError(
    415,
    'UNSUPPORTED_FILE_TYPE',
    extensionOf(filename) === '.ppt' ? LEGACY_PPT_MESSAGE : UNSUPPORTED_MESSAGE,
  );
}

/** Validate an uploaded file's name and contents. Returns what the file really is. */
export function validateDocumentUpload(file) {
  const originalName = sanitizeFilename(file.originalname);
  if (!isAllowedExtension(originalName)) throw unsupportedTypeError(originalName);
  if (file.size === 0) throw AppError.badRequest('This file is empty.', 'EMPTY_FILE');

  const detected = detectDocumentKind(file.buffer);
  const claimed = extensionOf(originalName) === '.pdf' ? 'pdf' : 'pptx';

  if (detected === 'legacy-office') throw unsupportedTypeError('file.ppt');
  if (detected !== claimed) {
    throw new AppError(
      415,
      'FILE_CONTENT_MISMATCH',
      `This file does not look like a valid ${DOCUMENT_TYPES[claimed].label} file. It may be corrupted or renamed.`,
    );
  }

  return { originalName, kind: detected, mimeType: DOCUMENT_TYPES[detected].mimeType };
}
