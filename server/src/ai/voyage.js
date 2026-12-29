import { logger } from '../config/logger.js';

const ENDPOINT = 'https://api.voyageai.com/v1/embeddings';
const BATCH_SIZE = 64;

/** Voyage AI embeddings over its REST API. */
export class VoyageEmbeddings {
  name = 'voyage';

  apiKey;
  model;
  dimensions;

  constructor(apiKey, model, dimensions) {
    this.apiKey = apiKey;
    this.model = model;
    this.dimensions = dimensions;
  }

  async embed(texts, inputType) {
    const vectors = [];
    for (let start = 0; start < texts.length; start += BATCH_SIZE) {
      vectors.push(...(await this.embedBatch(texts.slice(start, start + BATCH_SIZE), inputType)));
    }
    return vectors;
  }

  async embedBatch(input, inputType) {
    for (let attempt = 1; ; attempt += 1) {
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          input,
          model: this.model,
          input_type: inputType,
          output_dimension: this.dimensions,
          truncation: true,
        }),
      });

      if (response.ok) {
        const body = await response.json();
        return body.data.sort((a, b) => a.index - b.index).map((item) => item.embedding);
      }

      const retryable = response.status === 429 || response.status >= 500;
      const detail = await response.text().catch(() => '');
      if (!retryable || attempt >= 4) {
        throw new Error(`Voyage embeddings failed (${response.status}): ${detail.slice(0, 300)}`);
      }
      const delay = 1000 * 2 ** attempt;
      logger.warn({ status: response.status, attempt, delay }, 'Voyage embeddings retrying');
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
