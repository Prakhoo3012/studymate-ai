import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { GeminiProvider } from '../src/ai/gemini.js';
import { AIOutputError, AIRateLimitError, AIRefusalError } from '../src/ai/types.js';

// Drives the real @google/genai SDK against a stubbed fetch, so the request it
// sends and the way we read streamed answers are both checked without a key.

const sse = (chunks) =>
  new Response(chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\r\n\r\n`).join(''), {
    status: 200,
    headers: { 'Content-Type': 'text/event-stream' },
  });

const textChunk = (text, finishReason) => ({
  candidates: [{ content: { role: 'model', parts: [{ text }] }, ...(finishReason ? { finishReason } : {}) }],
});

function stubFetch(...responses) {
  const calls = [];
  const fetchMock = vi.fn(async (input, init) => {
    calls.push({ url: String(input.url ?? input), body: JSON.parse(init?.body ?? '{}') });
    const next = responses.shift();
    return typeof next === 'function' ? next() : next;
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
}

const provider = () => new GeminiProvider('test-key', 'gemini-3.8-flash', 'medium');

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Gemini provider', () => {
  const schema = z.object({ title: z.string(), level: z.enum(['beginner', 'advanced']) });

  it('sends system prompt, images and a JSON schema, and validates the streamed JSON', async () => {
    const calls = stubFetch(sse([textChunk('{"title":"Ohm'), textChunk('\'s law","level":"beginner"}', 'STOP')]));
    const result = await provider().generateStructured({
      task: 'slide-lesson',
      system: 'You are a teacher.',
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Explain this slide' },
            { type: 'image', mediaType: 'image/png', data: 'aGVsbG8=' },
          ],
        },
      ],
      schema,
    });

    expect(result).toEqual({ title: "Ohm's law", level: 'beginner' });
    const { url, body } = calls[0];
    expect(url).toContain('models/gemini-3.8-flash:streamGenerateContent');
    expect(JSON.stringify(body.systemInstruction)).toContain('You are a teacher.');
    expect(body.contents[0].role).toBe('user');
    expect(body.contents[0].parts[1].inlineData).toEqual({ mimeType: 'image/png', data: 'aGVsbG8=' });
    expect(body.generationConfig.responseMimeType).toBe('application/json');
    expect(body.generationConfig.responseJsonSchema.properties.level.enum).toEqual(['beginner', 'advanced']);
    expect(body.generationConfig.responseJsonSchema.$schema).toBeUndefined();
    expect(body.generationConfig.thinkingConfig.thinkingLevel).toBe('MEDIUM');
  });

  it('asks again when the JSON does not match the schema', async () => {
    const calls = stubFetch(
      sse([textChunk('{"title":"x","level":"expert"}', 'STOP')]),
      sse([textChunk('{"title":"x","level":"advanced"}', 'STOP')]),
    );
    const result = await provider().generateStructured({
      task: 'questions',
      system: 's',
      messages: [{ role: 'user', content: 'q' }],
      schema,
    });
    expect(result.level).toBe('advanced');
    expect(calls).toHaveLength(2);
  });

  it('reports cut-off answers, safety blocks and quota limits clearly', async () => {
    stubFetch(sse([textChunk('{"title":"x"', 'MAX_TOKENS')]));
    await expect(
      provider().generateStructured({
        task: 'questions',
        system: 's',
        messages: [{ role: 'user', content: 'q' }],
        schema,
      }),
    ).rejects.toBeInstanceOf(AIOutputError);

    stubFetch(sse([{ promptFeedback: { blockReason: 'SAFETY' } }]));
    await expect(
      provider().generateStructured({
        task: 'questions',
        system: 's',
        messages: [{ role: 'user', content: 'q' }],
        schema,
      }),
    ).rejects.toBeInstanceOf(AIRefusalError);

    const quota = () =>
      new Response(JSON.stringify({ error: { code: 429, message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED' } }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      });
    stubFetch(quota, quota, quota);
    const error = await provider()
      .streamText({ task: 'chat', system: 's', messages: [{ role: 'user', content: 'hi' }] }, () => {})
      .catch((e) => e);
    expect(error).toBeInstanceOf(AIRateLimitError);
    expect(error.message).toMatch(/free Gemini usage limit/);
  }, 30_000);

  it('streams chat text piece by piece and maps assistant turns to the model role', async () => {
    const calls = stubFetch(sse([textChunk('Current is '), textChunk('the same [S1].', 'STOP')]));
    const pieces = [];
    const full = await provider().streamText(
      {
        task: 'chat',
        system: 's',
        messages: [
          { role: 'user', content: 'first' },
          { role: 'assistant', content: 'answer' },
          { role: 'user', content: 'why?' },
        ],
      },
      (text) => pieces.push(text),
    );
    expect(pieces).toEqual(['Current is ', 'the same [S1].']);
    expect(full).toBe('Current is the same [S1].');
    expect(calls[0].body.contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
  });

  const busy = () =>
    new Response(
      JSON.stringify({
        error: { code: 503, message: 'This model is currently experiencing high demand.', status: 'UNAVAILABLE' },
      }),
      { status: 503, headers: { 'Content-Type': 'application/json' } },
    );

  it('switches to the fallback model when the main model is overloaded', async () => {
    // The SDK itself retries three times before giving up on the main model.
    const calls = stubFetch(busy, busy, busy, sse([textChunk('{"title":"x","level":"beginner"}', 'STOP')]));
    const gemini = new GeminiProvider('test-key', 'gemini-3.8-flash', 'medium', 'gemini-3.5-flash-lite');
    const result = await gemini.generateStructured({
      task: 'questions',
      system: 's',
      messages: [{ role: 'user', content: 'q' }],
      schema,
    });
    expect(result.title).toBe('x');
    expect(calls.at(-1).url).toContain('models/gemini-3.5-flash-lite:');
    expect(calls[0].url).toContain('models/gemini-3.8-flash:');
  }, 30_000);

  it('tells the student Gemini is busy when the fallback is overloaded too', async () => {
    stubFetch(busy, busy, busy, busy, busy, busy);
    const gemini = new GeminiProvider('test-key', 'gemini-3.8-flash', 'medium', 'gemini-3.5-flash-lite');
    const error = await gemini
      .streamText({ task: 'chat', system: 's', messages: [{ role: 'user', content: 'hi' }] }, () => {})
      .catch((e) => e);
    expect(error).toBeInstanceOf(AIRateLimitError);
    expect(error.message).toMatch(/very busy/);
  }, 30_000);

  it('gives up on a model that hangs and answers with the fallback', async () => {
    // A request that never answers until it is aborted.
    const hang = (init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      });
    const calls = [];
    const responses = [hang, () => sse([textChunk('{"title":"x","level":"beginner"}', 'STOP')])];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input, init) => {
        calls.push(String(input.url ?? input));
        return responses.shift()(init);
      }),
    );
    const gemini = new GeminiProvider('test-key', 'gemini-3.8-flash', 'medium', 'gemini-3.5-flash-lite');
    const result = await gemini.generateStructured({
      task: 'questions',
      system: 's',
      messages: [{ role: 'user', content: 'q' }],
      schema,
      timeouts: { idleMs: 300 },
    });
    expect(result.title).toBe('x');
    expect(calls[0]).toContain('gemini-3.8-flash');
    expect(calls[1]).toContain('gemini-3.5-flash-lite');
  });
});
