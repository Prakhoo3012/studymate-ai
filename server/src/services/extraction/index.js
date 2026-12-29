import { extractPdf } from './pdf.js';
import { extractPptx } from './pptx.js';

export * from './types.js';

export async function extractDocument(kind, buffer) {
  return kind === 'pdf' ? extractPdf(buffer) : extractPptx(buffer);
}
