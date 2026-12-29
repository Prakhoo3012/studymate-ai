import { ApiError, GoogleGenAI, ThinkingLevel } from '@google/genai';
import { z } from 'zod';
import { logger } from '../config/logger.js';
import { AIOutputError, AIRateLimitError, AIRefusalError } from './types.js';

// Finish reasons that mean Google's safety systems stopped the answer.
const BLOCKED_REASONS = new Set([
  'SAFETY',
  'RECITATION',
  'BLOCKLIST',
  'PROHIBITED_CONTENT',
  'SPII',
  'IMAGE_SAFETY',
  'IMAGE_PROHIBITED_CONTENT',
]);

// AI_EFFORT (shared with the Claude provider) → Gemini thinking level.
const THINKING_LEVELS = {
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
  xhigh: ThinkingLevel.HIGH,
  max: ThinkingLevel.HIGH,
};

// The JSON Schema keywords Gemini's structured output accepts.
const SCHEMA_KEYS = new Set([
  '$id',
  '$defs',
  '$ref',
  '$anchor',
  'type',
  'format',
  'title',
  'description',
  'enum',
  'items',
  'prefixItems',
  'minItems',
  'maxItems',
  'minimum',
  'maximum',
  'anyOf',
  'oneOf',
  'properties',
  'additionalProperties',
  'required',
  'propertyOrdering',
]);

/** Drops JSON Schema keywords Gemini does not support (zod emits a few, such as $schema). */
function cleanSchema(node) {
  if (Array.isArray(node)) return node.map(cleanSchema);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (!SCHEMA_KEYS.has(key)) continue;
    if (key === 'properties' || key === '$defs') {
      out[key] = Object.fromEntries(Object.entries(value).map(([name, child]) => [name, cleanSchema(child)]));
    } else {
      out[key] = typeof value === 'object' ? cleanSchema(value) : value;
    }
  }
  return out;
}

function toParts(content) {
  if (typeof content === 'string') return [{ text: content }];
  return content.map((part) => {
    if (part.type === 'text') return { text: part.text };
    if (part.type === 'image') return { inlineData: { mimeType: part.mediaType, data: part.data } };
    return { inlineData: { mimeType: 'application/pdf', data: part.data } };
  });
}

function toContents(turns) {
  return turns.map((turn) => ({ role: turn.role === 'assistant' ? 'model' : 'user', parts: toParts(turn.content) }));
}

// An overloaded model sometimes hangs instead of answering 503. Give up on a
// call that sends nothing for this long, and cap any single answer.
const IDLE_TIMEOUT_MS = 90_000;
const TOTAL_TIMEOUT_MS = 10 * 60_000;

/** Gemini sent nothing for too long (treated like an overload). */
class GeminiTimeoutError extends Error {
  constructor() {
    super('Gemini did not respond in time.');
    this.name = 'GeminiTimeoutError';
  }
}

/** Google reports overload as 503 UNAVAILABLE ("high demand"); worth trying another model. */
function isOverloaded(error) {
  if (error instanceof GeminiTimeoutError) return true;
  return error instanceof ApiError && (error.status === 503 || error.status === 529);
}

/** Turns quota and overload errors into messages the student can act on; other errors pass through. */
function translateError(error) {
  if (isOverloaded(error)) {
    return new AIRateLimitError('Gemini is very busy right now. Please try again in a few minutes.');
  }
  if (error instanceof ApiError && error.status === 429) {
    return new AIRateLimitError(
      'The free Gemini usage limit has been reached for now. Wait a minute and try again; if it keeps happening, the daily limit is used up (it resets at midnight Pacific time).',
    );
  }
  return error;
}

function checkFinish(response) {
  if (response.promptFeedback?.blockReason) throw new AIRefusalError();
  const reason = response.candidates?.[0]?.finishReason;
  if (reason && BLOCKED_REASONS.has(reason)) throw new AIRefusalError();
  return reason;
}

export class GeminiProvider {
  name = 'gemini';
  client;

  model;
  fallbackModel;
  effort;

  constructor(apiKey, model, effort, fallbackModel) {
    this.model = model;
    this.effort = effort;
    this.fallbackModel = fallbackModel && fallbackModel !== model ? fallbackModel : null;
    // Retries cover short per-minute rate limits and brief outages.
    this.client = new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 3 } } });
  }

  /** Runs a call on the main model, and once on the fallback model if the main one is overloaded. */
  async withFallback(task, run, canRetry = () => true) {
    try {
      return await run(this.model);
    } catch (error) {
      if (!this.fallbackModel || !isOverloaded(error) || !canRetry()) throw error;
      logger.warn({ task, model: this.model, fallback: this.fallbackModel }, 'Gemini model overloaded; using fallback');
      return run(this.fallbackModel);
    }
  }

  /**
   * Streams one call, handing each chunk to onChunk. Cancels it if no chunk
   * arrives for IDLE_TIMEOUT_MS (or it runs past TOTAL_TIMEOUT_MS), and when
   * the caller's signal aborts (the student pressed Stop).
   */
  async watchedStream(params, outerSignal, onChunk, timeouts = {}) {
    const idleMs = timeouts.idleMs ?? IDLE_TIMEOUT_MS;
    const controller = new AbortController();
    let timedOut = false;
    const expire = () => {
      timedOut = true;
      controller.abort();
    };
    const onOuterAbort = () => controller.abort(outerSignal.reason);
    if (outerSignal?.aborted) onOuterAbort();
    outerSignal?.addEventListener('abort', onOuterAbort, { once: true });
    let idle = setTimeout(expire, idleMs);
    const total = setTimeout(expire, timeouts.totalMs ?? TOTAL_TIMEOUT_MS);
    try {
      const stream = await this.client.models.generateContentStream({
        ...params,
        config: { ...params.config, abortSignal: controller.signal },
      });
      for await (const chunk of stream) {
        clearTimeout(idle);
        idle = setTimeout(expire, idleMs);
        onChunk(chunk);
      }
    } catch (error) {
      if (timedOut) throw new GeminiTimeoutError();
      throw error;
    } finally {
      clearTimeout(idle);
      clearTimeout(total);
      outerSignal?.removeEventListener('abort', onOuterAbort);
    }
  }

  config(request) {
    return {
      systemInstruction: request.system,
      maxOutputTokens: request.maxTokens ?? 16000,
      thinkingConfig: { thinkingLevel: THINKING_LEVELS[this.effort] ?? ThinkingLevel.MEDIUM },
    };
  }

  async generateStructured(request) {
    const jsonSchema = cleanSchema(z.toJSONSchema(request.schema));
    // An answer that does not match the schema can succeed when asked again.
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      let text = '';
      let finish;
      try {
        await this.withFallback(request.task, async (model) => {
          text = '';
          finish = undefined;
          // Streamed so long outputs (outlines, topic lessons) never hit request timeouts.
          await this.watchedStream(
            {
              model,
              contents: toContents(request.messages),
              config: { ...this.config(request), responseMimeType: 'application/json', responseJsonSchema: jsonSchema },
            },
            request.signal,
            (chunk) => {
              finish = checkFinish(chunk) ?? finish;
              text += chunk.text ?? '';
            },
            request.timeouts,
          );
        });
      } catch (error) {
        throw translateError(error);
      }

      logger.debug({ task: request.task, finish, chars: text.length }, 'Gemini structured call');
      if (finish === 'MAX_TOKENS') throw new AIOutputError('The AI response was too long and got cut off.');

      let parsed;
      try {
        parsed = request.schema.safeParse(JSON.parse(text));
      } catch {
        parsed = { success: false };
      }
      if (parsed.success) return parsed.data;
      logger.warn({ task: request.task, attempt, finish }, 'Gemini returned JSON that does not match the schema');
    }
    throw new AIOutputError('The AI did not return a usable answer. Please try again.');
  }

  async streamText(request, onText) {
    let full = '';
    try {
      await this.withFallback(
        request.task,
        async (model) => {
          await this.watchedStream(
            { model, contents: toContents(request.messages), config: this.config(request) },
            request.signal,
            (chunk) => {
              checkFinish(chunk);
              const text = chunk.text ?? '';
              if (text) {
                full += text;
                onText(text);
              }
            },
            request.timeouts,
          );
        },
        // Switch models only if the student has not already seen part of an answer.
        () => full === '' && !request.signal?.aborted,
      );
    } catch (error) {
      throw translateError(error);
    }
    return full;
  }
}
