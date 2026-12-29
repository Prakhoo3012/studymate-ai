import { env } from '../config/env.js';
import { AnthropicProvider } from './anthropic.js';
import { FakeAIProvider, FakeEmbeddings } from './fake.js';
import { GeminiProvider } from './gemini.js';
import { AINotConfiguredError } from './types.js';
import { VoyageEmbeddings } from './voyage.js';

export * from './types.js';

let ai;
let embeddings;

function createAI() {
  if (env.AI_PROVIDER === 'fake') return new FakeAIProvider();
  if (env.AI_PROVIDER === 'anthropic') {
    return env.ANTHROPIC_API_KEY ? new AnthropicProvider(env.ANTHROPIC_API_KEY, env.AI_MODEL, env.AI_EFFORT) : null;
  }
  return env.GEMINI_API_KEY
    ? new GeminiProvider(env.GEMINI_API_KEY, env.GEMINI_MODEL, env.AI_EFFORT, env.GEMINI_FALLBACK_MODEL || null)
    : null;
}

function createEmbeddings() {
  if (env.EMBEDDING_PROVIDER === 'fake') return new FakeEmbeddings(env.EMBEDDING_DIMENSIONS);
  if (!env.VOYAGE_API_KEY) return null;
  return new VoyageEmbeddings(env.VOYAGE_API_KEY, env.EMBEDDING_MODEL, env.EMBEDDING_DIMENSIONS);
}

/** The .env setting that turns AI on for the selected provider, for messages. */
export const AI_KEY_NAME = env.AI_PROVIDER === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'GEMINI_API_KEY';

export function isAIConfigured() {
  if (ai === undefined) ai = createAI();
  return ai !== null;
}

export function isEmbeddingConfigured() {
  if (embeddings === undefined) embeddings = createEmbeddings();
  return embeddings !== null;
}

/** The configured language model. Throws AINotConfiguredError when no key is set. */
export function getAI() {
  if (!isAIConfigured()) throw new AINotConfiguredError(`AI teaching features (${AI_KEY_NAME})`);
  return ai;
}

export function getEmbeddings() {
  if (!isEmbeddingConfigured()) throw new AINotConfiguredError('Semantic search (VOYAGE_API_KEY)');
  return embeddings;
}
