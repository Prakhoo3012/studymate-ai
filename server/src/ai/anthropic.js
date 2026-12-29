import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { logger } from '../config/logger.js';
import { AIOutputError, AIRefusalError } from './types.js';

// Server-side refusal fallback: if a safety classifier declines, the API
// re-runs the request on a fallback model inside the same call.
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

function toBlocks(content) {
  if (typeof content === 'string') return content;
  return content.map((part) => {
    if (part.type === 'text') return { type: 'text', text: part.text };
    if (part.type === 'image') {
      return { type: 'image', source: { type: 'base64', media_type: part.mediaType, data: part.data } };
    }
    return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: part.data } };
  });
}

function toMessages(turns) {
  return turns.map((turn) => ({ role: turn.role, content: toBlocks(turn.content) }));
}

export class AnthropicProvider {
  name = 'anthropic';
  client;

  model;
  effort;

  constructor(apiKey, model, effort) {
    this.model = model;
    this.effort = effort;
    this.client = new Anthropic({ apiKey, maxRetries: 3 });
  }

  async generateStructured(request) {
    // A response that fails schema enforcement can succeed when resent.
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      let response;
      try {
        // Streamed so long outputs (outlines, topic lessons) never hit request timeouts.
        const stream = this.client.beta.messages.stream({
          model: this.model,
          max_tokens: request.maxTokens ?? 16000,
          betas: [FALLBACK_BETA],
          fallbacks: 'default',
          thinking: { type: 'adaptive' },
          output_config: { effort: this.effort, format: betaZodOutputFormat(request.schema) },
          // The system prompt is stable per task, so it is cached across calls.
          system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
          messages: toMessages(request.messages),
        });
        response = await stream.finalMessage();
      } catch (error) {
        // Parsing raises a plain error when the JSON is unusable; API errors are rethrown.
        if (error instanceof Anthropic.APIError) throw error;
        logger.warn({ err: error, task: request.task, attempt }, 'Structured output could not be parsed');
        continue;
      }

      logger.debug({ task: request.task, usage: response.usage, stop: response.stop_reason }, 'Claude structured call');

      if (response.stop_reason === 'refusal') throw new AIRefusalError();
      if (response.stop_reason === 'max_tokens') {
        throw new AIOutputError('The AI response was too long and got cut off.');
      }
      if (response.stop_reason === 'schema_enforcement_failed' || !response.parsed_output) {
        logger.warn({ task: request.task, attempt, stop: response.stop_reason }, 'Retrying structured output');
        continue;
      }
      return response.parsed_output;
    }
    throw new AIOutputError('The AI did not return a usable answer. Please try again.');
  }

  async streamText(request, onText) {
    const stream = this.client.beta.messages.stream(
      {
        model: this.model,
        max_tokens: request.maxTokens ?? 16000,
        betas: [FALLBACK_BETA],
        fallbacks: 'default',
        thinking: { type: 'adaptive' },
        output_config: { effort: this.effort },
        system: [{ type: 'text', text: request.system, cache_control: { type: 'ephemeral' } }],
        messages: toMessages(request.messages),
      },
      { signal: request.signal },
    );
    stream.on('text', (text) => onText(text));
    const final = await stream.finalMessage();
    if (final.stop_reason === 'refusal') throw new AIRefusalError();
    return final.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('');
  }
}
