import { renderMaterial } from '../ai/prompts.js';

/** Everything known about a slide as plain text, for prompts and search. */
export function slideToText(slide) {
  const parts = [];
  if (slide.title) parts.push(`Title: ${slide.title}`);
  if (slide.bullets.length) {
    parts.push(slide.bullets.map((b) => `${'  '.repeat(Math.max(0, b.level))}- ${b.text}`).join('\n'));
  } else if (slide.text) {
    parts.push(slide.text);
  }
  if (slide.formulas.length) parts.push(`Equations:\n${slide.formulas.map((f) => `- ${f}`).join('\n')}`);
  if (slide.tables.length) parts.push(`Tables:\n${slide.tables.join('\n\n')}`);
  if (slide.ocrText.trim()) parts.push(`Text in images/scan:\n${slide.ocrText.trim()}`);
  if (slide.visualDescription.trim()) parts.push(`Figure description: ${slide.visualDescription.trim()}`);
  if (slide.notes.trim()) parts.push(`Speaker notes:\n${slide.notes.trim()}`);
  return parts.join('\n\n');
}

const MAX_SOURCE_CHARS = 8000;

/** Number the material S1..Sn and render it inside <course_material>. */
export function buildMaterial(items) {
  const seen = new Set();
  const sources = [];
  const keys = new Map();
  for (const item of items) {
    const id = `${item.documentId}:${item.slideNumber}`;
    if (seen.has(id) || !item.text.trim()) continue;
    seen.add(id);
    const key = `S${sources.length + 1}`;
    const text = item.text.length > MAX_SOURCE_CHARS ? `${item.text.slice(0, MAX_SOURCE_CHARS)}…` : item.text;
    sources.push({ key, documentName: item.documentName, slideNumber: item.slideNumber, role: item.role, text });
    keys.set(key, {
      documentId: item.documentId,
      documentName: item.documentName,
      slideNumber: item.slideNumber,
      text,
    });
  }
  return { prompt: renderMaterial(sources), sources, keys };
}

/** Turn model-cited keys back into slide references, dropping unknown keys. */
export function resolveKeys(material, keys) {
  const refs = [];
  const seen = new Set();
  for (const raw of keys) {
    const key = raw
      .trim()
      .replace(/^\[|\]$/g, '')
      .toUpperCase();
    const hit = material.keys.get(key);
    if (!hit) continue;
    const id = `${hit.documentId}:${hit.slideNumber}`;
    if (seen.has(id)) continue;
    seen.add(id);
    refs.push({ documentId: hit.documentId, slideNumber: hit.slideNumber });
  }
  return refs;
}
