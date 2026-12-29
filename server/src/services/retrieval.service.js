import { Types } from 'mongoose';
import { getEmbeddings, isEmbeddingConfigured } from '../ai/index.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ContentChunk, VECTOR_INDEX_NAME } from '../models/index.js';
import { slideToText } from './material.js';

// ─── Chunking ─────────────────────────────────────────────────────────────

const TARGET_CHARS = 1400;
const OVERLAP_CHARS = 200;
const MIN_CHARS = 300;

/**
 * Slides are natural chunks. Long slides are split with overlap; runs of very
 * short slides are merged so each chunk carries enough meaning to embed.
 */
export function chunkSlides(slides) {
  const chunks = [];
  let pending = null;

  const flush = () => {
    if (pending && pending.text.trim()) chunks.push(pending);
    pending = null;
  };

  for (const slide of [...slides].sort((a, b) => a.slideNumber - b.slideNumber)) {
    const text = slideToText(slide).trim();
    if (!text) continue;
    const labelled = `[Slide ${slide.slideNumber}]\n${text}`;

    if (labelled.length > TARGET_CHARS) {
      flush();
      for (let start = 0; start < labelled.length; start += TARGET_CHARS - OVERLAP_CHARS) {
        const piece = labelled.slice(start, start + TARGET_CHARS);
        chunks.push({
          slideNumbers: [slide.slideNumber],
          text: start === 0 ? piece : `[Slide ${slide.slideNumber}, continued]\n${piece}`,
        });
        if (start + TARGET_CHARS >= labelled.length) break;
      }
      continue;
    }

    if (pending) {
      const current = pending;
      if (
        current.text.length < MIN_CHARS &&
        current.slideNumbers.length < 3 &&
        current.text.length + labelled.length <= TARGET_CHARS
      ) {
        current.slideNumbers.push(slide.slideNumber);
        current.text += `\n\n${labelled}`;
        continue;
      }
      flush();
    }
    pending = { slideNumbers: [slide.slideNumber], text: labelled };
  }
  flush();
  return chunks;
}

/** Replace the document's chunks. Returns a warning when embeddings could not be created. */
export async function indexDocument(document, slides) {
  await ContentChunk.deleteMany({ documentId: document._id });
  const drafts = chunkSlides(slides);
  if (drafts.length === 0) return null;

  let vectors = null;
  let warning = null;
  if (isEmbeddingConfigured()) {
    try {
      const embedder = getEmbeddings();
      vectors = await embedder.embed(
        drafts.map((chunk) => `Document: ${document.originalName}\n${chunk.text}`),
        'document',
      );
    } catch (err) {
      logger.error({ err, documentId: document._id.toString() }, 'Embedding failed');
      warning =
        'Semantic search could not be prepared for this file (embedding service error); keyword search is used instead. Reprocess the file to try again.';
    }
  } else {
    warning = 'Semantic search is not configured (VOYAGE_API_KEY), so the doubt solver uses keyword search.';
  }

  await ContentChunk.insertMany(
    drafts.map((chunk, chunkIndex) => ({
      userId: document.userId,
      subjectId: document.subjectId,
      documentId: document._id,
      slideNumbers: chunk.slideNumbers,
      chunkIndex,
      text: chunk.text,
      embedding: vectors?.[chunkIndex] ?? [],
      embeddingModel: vectors ? getEmbeddings().model : '',
    })),
  );
  return warning;
}

// ─── Atlas Vector Search index ────────────────────────────────────────────

let indexReady = null;

/** Create the Atlas Vector Search index if it does not exist. Safe to call repeatedly. */
export function ensureVectorIndex() {
  if (env.VECTOR_SEARCH !== 'atlas') return Promise.resolve(false);
  indexReady ??= (async () => {
    try {
      await ContentChunk.createCollection().catch(() => undefined);
      const existing = await ContentChunk.collection.listSearchIndexes(VECTOR_INDEX_NAME).toArray();
      if (existing.length === 0) {
        await ContentChunk.collection.createSearchIndex({
          name: VECTOR_INDEX_NAME,
          type: 'vectorSearch',
          definition: {
            fields: [
              { type: 'vector', path: 'embedding', numDimensions: env.EMBEDDING_DIMENSIONS, similarity: 'cosine' },
              { type: 'filter', path: 'userId' },
              { type: 'filter', path: 'subjectId' },
              { type: 'filter', path: 'documentId' },
            ],
          },
        });
        logger.info('Created Atlas Vector Search index (it takes a minute to become queryable)');
      }
      return true;
    } catch (err) {
      logger.warn({ err }, 'Atlas Vector Search unavailable; using in-app similarity search');
      return false;
    }
  })();
  return indexReady;
}

// ─── Search ───────────────────────────────────────────────────────────────

function cosine(a, b) {
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const STOPWORDS = new Set(
  'a an and are as at be by can do does for from how i in is it me of on or that the this to was what when where which who why will with you your'.split(
    ' ',
  ),
);

function terms(text) {
  return (
    text
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu)
      ?.filter((t) => t.length > 1 && !STOPWORDS.has(t)) ?? []
  );
}

/** Keyword (BM25-style) scoring, used when no embeddings exist. */
function keywordRank(query, chunks, limit) {
  const queryTerms = [...new Set(terms(query))];
  if (queryTerms.length === 0) return [];
  const docs = chunks.map((chunk) => {
    const counts = new Map();
    const tokens = terms(chunk.text);
    for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
    return { chunk, counts, length: tokens.length };
  });
  const avgLength = docs.reduce((sum, d) => sum + d.length, 0) / Math.max(docs.length, 1);
  const df = new Map(queryTerms.map((term) => [term, docs.filter((d) => d.counts.has(term)).length]));
  return docs
    .map(({ chunk, counts, length }) => {
      let score = 0;
      for (const term of queryTerms) {
        const tf = counts.get(term) ?? 0;
        if (!tf) continue;
        const idf = Math.log(1 + (docs.length - df.get(term) + 0.5) / (df.get(term) + 0.5));
        score += idf * ((tf * 2.2) / (tf + 1.2 * (0.25 + 0.75 * (length / avgLength))));
      }
      return {
        chunkId: chunk._id,
        documentId: chunk.documentId,
        slideNumbers: chunk.slideNumbers,
        text: chunk.text,
        score,
      };
    })
    .filter((hit) => hit.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Find the course material most relevant to a question, within one subject. */
export async function searchSubject(userId, subjectId, query, limit = 6) {
  const filter = { userId, subjectId };
  const hasVectors =
    isEmbeddingConfigured() && (await ContentChunk.exists({ ...filter, 'embedding.0': { $exists: true } }));

  if (hasVectors) {
    const [queryVector] = await getEmbeddings().embed([query], 'query');
    if (queryVector) {
      if (await ensureVectorIndex()) {
        try {
          const hits = await ContentChunk.aggregate([
            {
              $vectorSearch: {
                index: VECTOR_INDEX_NAME,
                path: 'embedding',
                queryVector,
                numCandidates: Math.max(limit * 20, 100),
                limit,
                filter: { userId: { $eq: userId }, subjectId: { $eq: subjectId } },
              },
            },
            { $project: { documentId: 1, slideNumbers: 1, text: 1, score: { $meta: 'vectorSearchScore' } } },
          ]);
          if (hits.length > 0) return hits.map((hit) => ({ ...hit, chunkId: hit._id }));
          // An empty result can mean the index is still building: fall through.
        } catch (err) {
          logger.warn({ err }, 'Vector search failed; falling back to in-app similarity');
        }
      }
      const chunks = await ContentChunk.find(filter).select('+embedding documentId slideNumbers text').lean();
      return chunks
        .filter((chunk) => chunk.embedding.length === queryVector.length)
        .map((chunk) => ({
          chunkId: chunk._id,
          documentId: chunk.documentId,
          slideNumbers: chunk.slideNumbers,
          text: chunk.text,
          score: cosine(queryVector, chunk.embedding),
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    }
  }

  const chunks = await ContentChunk.find(filter).select('documentId slideNumbers text').lean();
  return keywordRank(query, chunks, limit);
}

export function asObjectId(id) {
  return typeof id === 'string' ? new Types.ObjectId(id) : id;
}
