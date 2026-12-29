import { PDFDocument } from 'pdf-lib';
import { Types } from 'mongoose';
import { AIRateLimitError, AIRefusalError, AI_KEY_NAME, getAI, isAIConfigured } from '../ai/index.js';
import { VISION_PDF_SYSTEM, VISION_SLIDE_SYSTEM, neutralize } from '../ai/prompts.js';
import { visionPdfSchema, visionSlideSchema } from '../ai/schemas.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ContentChunk, DocumentModel, Lesson, LessonSource, Slide } from '../models/index.js';
import { enqueue, PermanentJobError } from '../queues/index.js';
import { AppError } from '../utils/AppError.js';
import { mapLimit } from '../utils/concurrency.js';
import { extractDocument, ExtractionError } from './extraction/index.js';
import { requestOutlineBuild } from './outline.service.js';
import { indexDocument } from './retrieval.service.js';
import { storage } from './storage/index.js';

const MAX_IMAGES_PER_SLIDE = 8;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** Keep images under 5 MB once base64-encoded (Claude's limit; well within Gemini's). */
const MAX_VISION_IMAGE_BYTES = 3_700_000;
const MIN_VISION_IMAGE_BYTES = 4_000;
const PDF_PAGES_PER_VISION_CALL = 5;
const SPARSE_TEXT_CHARS = 40;

class DocumentGoneError extends Error {}

async function streamToBuffer(stream) {
  const parts = [];
  for await (const part of stream) parts.push(Buffer.isBuffer(part) ? part : Buffer.from(part));
  return Buffer.concat(parts);
}

function slideImagePrefix(document) {
  return `users/${document.userId}/subjects/${document.subjectId}/documents/${document._id}/slides/`;
}

/** Remove everything derived from a document (slides, images, chunks). */
export async function clearDerivedContent(document) {
  const slides = await Slide.find({ documentId: document._id }).select('images').lean();
  const keys = slides.flatMap((slide) => slide.images.map((image) => image.storageKey));
  const slideIds = slides.map((slide) => slide._id);
  await Promise.all([
    Slide.deleteMany({ documentId: document._id }),
    ContentChunk.deleteMany({ documentId: document._id }),
    // Slide lessons point at slide ids, which change when a file is reprocessed.
    Lesson.deleteMany({ mode: 'slide', slideId: { $in: slideIds } }),
    LessonSource.deleteMany({ documentId: document._id }),
  ]);
  const results = await Promise.allSettled(keys.map((key) => storage.delete(key)));
  const failed = results.filter((r) => r.status === 'rejected').length;
  if (failed) logger.error({ documentId: document._id.toString(), failed }, 'Orphaned slide images: delete failed');
}

async function update(documentId, set) {
  const result = await DocumentModel.updateOne({ _id: documentId }, { $set: set });
  if (result.matchedCount === 0) throw new DocumentGoneError();
}

async function saveSlides(document, extracted) {
  const prefix = slideImagePrefix(document);
  const rows = [];
  for (const slide of extracted) {
    const images = [];
    for (const [index, image] of slide.images.slice(0, MAX_IMAGES_PER_SLIDE).entries()) {
      if (image.data.length > MAX_IMAGE_BYTES) continue;
      const storageKey = `${prefix}${slide.slideNumber}-${index + 1}${image.extension}`;
      await storage.put(storageKey, image.data, image.contentType);
      images.push({ storageKey, contentType: image.contentType, sizeBytes: image.data.length });
    }
    rows.push({
      userId: document.userId,
      subjectId: document.subjectId,
      documentId: document._id,
      slideNumber: slide.slideNumber,
      title: slide.title,
      text: slide.text,
      bullets: slide.bullets,
      notes: slide.notes,
      formulas: slide.formulas,
      tables: slide.tables,
      images,
      hasImages: slide.hasImages,
    });
  }
  await Slide.insertMany(rows);
}

/** Pages worth showing to the vision model: scans and slides with pictures. */
function visionCandidates(slides) {
  return slides.filter((slide) => slide.hasImages || slide.text.replace(/\s/g, '').length < SPARSE_TEXT_CHARS);
}

async function analyzePdfPages(document, buffer, slides) {
  const source = await PDFDocument.load(buffer, { updateMetadata: false });
  const batches = [];
  for (let i = 0; i < slides.length; i += PDF_PAGES_PER_VISION_CALL)
    batches.push(slides.slice(i, i + PDF_PAGES_PER_VISION_CALL));

  let failures = 0;
  await mapLimit(batches, 2, async (batch) => {
    try {
      const subset = await PDFDocument.create();
      const pages = await subset.copyPages(
        source,
        batch.map((slide) => slide.slideNumber - 1),
      );
      pages.forEach((page) => subset.addPage(page));
      const data = Buffer.from(await subset.save()).toString('base64');
      const pageNumbers = batch.map((slide) => slide.slideNumber);
      const result = await getAI().generateStructured({
        task: 'vision-pdf',
        system: VISION_PDF_SYSTEM,
        schema: visionPdfSchema,
        maxTokens: 12000,
        input: { pageNumbers },
        messages: [
          {
            role: 'user',
            content: [
              { type: 'pdf', data },
              {
                type: 'text',
                text: `These are pages ${pageNumbers.join(', ')} of “${neutralize(document.originalName)}”, attached as pages 1-${batch.length}.`,
              },
            ],
          },
        ],
      });
      for (const page of result.pages) {
        const slide = batch[page.pageNumber - 1];
        if (!slide) continue;
        await Slide.updateOne(
          { _id: slide._id },
          {
            $set: {
              ocrText: page.extractedText.trim(),
              visualDescription: page.visualDescription.trim(),
              hasDiagram: page.hasDiagram,
            },
          },
        );
      }
    } catch (err) {
      failures += batch.length;
      logger.warn({ err, documentId: document._id.toString() }, 'Vision analysis failed for PDF pages');
    }
  });
  return failures;
}

async function analyzePptxSlides(document, slides) {
  let failures = 0;
  await mapLimit(slides, 3, async (slide) => {
    const images = [];
    for (const image of slide.images) {
      if (image.sizeBytes > MAX_VISION_IMAGE_BYTES || image.sizeBytes < MIN_VISION_IMAGE_BYTES) continue;
      const object = await storage.get(image.storageKey);
      images.push({
        type: 'image',
        mediaType: image.contentType,
        data: (await streamToBuffer(object.stream)).toString('base64'),
      });
      if (images.length >= 4) break;
    }
    if (images.length === 0) return;
    try {
      const result = await getAI().generateStructured({
        task: 'vision-slide',
        system: VISION_SLIDE_SYSTEM,
        schema: visionSlideSchema,
        maxTokens: 6000,
        input: { slideNumber: slide.slideNumber },
        messages: [
          {
            role: 'user',
            content: [
              ...images,
              {
                type: 'text',
                text: `Images from slide ${slide.slideNumber} of “${neutralize(document.originalName)}”. The slide's own text:\n${neutralize(slide.text).slice(0, 3000)}`,
              },
            ],
          },
        ],
      });
      await Slide.updateOne(
        { _id: slide._id },
        {
          $set: {
            ocrText: result.extractedText.trim(),
            visualDescription: result.visualDescription.trim(),
            hasDiagram: result.hasDiagram,
          },
        },
      );
    } catch (err) {
      failures += 1;
      logger.warn(
        { err, documentId: document._id.toString(), slide: slide.slideNumber },
        'Vision analysis failed for slide',
      );
    }
  });
  return failures;
}

/**
 * The document pipeline: extract → store slides → vision (OCR + diagrams) →
 * chunk → embed → ready. Runs in the background worker, never in a request.
 */
export async function processDocument(documentId, context) {
  const document = await DocumentModel.findById(documentId);
  if (!document) return; // deleted before the job ran

  try {
    await update(document._id, {
      status: 'PROCESSING',
      stage: 'extracting',
      progress: 5,
      processingError: null,
      warnings: [],
      processingStartedAt: new Date(),
    });
    const warnings = [];

    const buffer = await streamToBuffer((await storage.get(document.storageKey)).stream);
    const extracted = await extractDocument(document.kind, buffer);
    warnings.push(...extracted.warnings);

    await clearDerivedContent(document);
    await saveSlides(document, extracted.slides);
    await update(document._id, { pageCount: extracted.slides.length, stage: 'analyzing_visuals', progress: 35 });

    let slides = await Slide.find({ documentId: document._id }).sort({ slideNumber: 1 });
    const candidates = visionCandidates(slides);
    if (candidates.length > 0) {
      if (!isAIConfigured()) {
        warnings.push(
          `${candidates.length} page(s) contain images or scans, but AI vision is not configured (${AI_KEY_NAME}), so their pictures were not read.`,
        );
      } else {
        const selected = candidates.slice(0, env.VISION_MAX_PAGES_PER_DOCUMENT);
        if (candidates.length > selected.length) {
          warnings.push(
            `Only the first ${selected.length} of ${candidates.length} pages with images were analysed (VISION_MAX_PAGES_PER_DOCUMENT).`,
          );
        }
        const failures =
          document.kind === 'pdf'
            ? await analyzePdfPages(document, buffer, selected)
            : await analyzePptxSlides(document, selected);
        if (failures > 0) warnings.push(`Images on ${failures} page(s) could not be analysed.`);
      }
      slides = await Slide.find({ documentId: document._id }).sort({ slideNumber: 1 });
    }

    if (slides.every((slide) => !slide.text.trim() && !slide.ocrText.trim())) {
      throw new ExtractionError(
        isAIConfigured()
          ? 'No readable text was found in this file.'
          : `No text was found in this file. It looks scanned; configure AI vision (${AI_KEY_NAME}) and reprocess it.`,
      );
    }

    await update(document._id, { stage: 'indexing', progress: 75 });
    const indexWarning = await indexDocument(document, slides);
    if (indexWarning) warnings.push(indexWarning);

    await update(document._id, {
      status: 'COMPLETED',
      stage: 'done',
      progress: 100,
      warnings,
      processedAt: new Date(),
    });
    await requestOutlineBuild(document.subjectId);
  } catch (error) {
    if (error instanceof DocumentGoneError) {
      await clearDerivedContent(document);
      return;
    }
    const permanent =
      error instanceof ExtractionError ||
      error instanceof PermanentJobError ||
      error instanceof AIRefusalError ||
      error instanceof AIRateLimitError;
    if (!permanent && !context.isFinalAttempt) {
      logger.warn({ err: error, documentId }, 'Processing failed; will retry');
      await DocumentModel.updateOne(
        { _id: document._id },
        { $set: { status: 'QUEUED', stage: 'queued', progress: 0 } },
      );
      throw error;
    }
    logger.error({ err: error, documentId }, 'Processing failed');
    await DocumentModel.updateOne(
      { _id: document._id },
      {
        $set: {
          status: 'FAILED',
          processingError: permanent ? error.message : 'Processing failed unexpectedly. Try reprocessing the file.',
        },
      },
    );
  }
}

/** Put a document in the queue (after upload, or when the student asks to reprocess). */
/**
 * Marks a document QUEUED and hands it to the queue. Returns the document as
 * this request left it: once queued, a worker may already be changing it, so
 * callers report this snapshot instead of reading it back.
 */
export async function queueDocumentProcessing(documentId) {
  const queued = await DocumentModel.findOneAndUpdate(
    { _id: documentId },
    { $set: { status: 'QUEUED', stage: 'queued', progress: 0, processingError: null } },
    { returnDocument: 'after' },
  );
  try {
    await enqueue('process-document', { documentId: documentId.toString() });
    return queued;
  } catch (err) {
    logger.error({ err, documentId: documentId.toString() }, 'Could not queue document');
    return DocumentModel.findOneAndUpdate(
      { _id: documentId },
      {
        $set: {
          status: 'FAILED',
          processingError: 'The processing queue is unavailable. Try reprocessing in a moment.',
        },
      },
      { returnDocument: 'after' },
    );
  }
}

export async function reprocessDocument(userId, documentId) {
  const document = await DocumentModel.findOne({ _id: documentId, userId });
  if (!document) throw AppError.notFound('Document not found.', 'DOCUMENT_NOT_FOUND');
  if (document.status === 'QUEUED' || document.status === 'PROCESSING') {
    const startedAt = document.processingStartedAt ?? document.updatedAt;
    // Allow a retry only if the job looks stuck.
    if (Date.now() - startedAt.getTime() < 15 * 60 * 1000) {
      throw AppError.conflict('This file is already being processed.', 'ALREADY_PROCESSING');
    }
  }
  return queueDocumentProcessing(document._id);
}
