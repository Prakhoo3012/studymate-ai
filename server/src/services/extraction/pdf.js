import { getDocument, OPS } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { bulletsFromLines, ExtractionError } from './types.js';

const IMAGE_OPS = new Set([OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageXObjectRepeat]);

/** Group pdf.js text items into lines (same baseline), top to bottom. */
function toLines(items) {
  const lines = [];
  for (const item of items) {
    if (!item.str.trim()) continue;
    const y = item.transform[5] ?? 0;
    const x = item.transform[4] ?? 0;
    const line = lines.find((candidate) => Math.abs(candidate.y - y) < Math.max(2, item.height * 0.4));
    if (line) {
      line.parts.push(item);
      line.x = Math.min(line.x, x);
      line.size = Math.max(line.size, item.height);
    } else {
      lines.push({ y, x, size: item.height, parts: [item] });
    }
  }
  return lines
    .sort((a, b) => b.y - a.y)
    .map((line) => ({
      text: line.parts
        .sort((a, b) => (a.transform[4] ?? 0) - (b.transform[4] ?? 0))
        .map((part) => part.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
      indent: line.x,
      size: line.size,
    }));
}

export async function extractPdf(buffer) {
  // pdf.js 6 never evaluates font code; fonts are not loaded at all here.
  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    disableFontFace: true,
    useSystemFonts: false,
    verbosity: 0,
  });
  let pdf;
  try {
    pdf = await loadingTask.promise;
  } catch (error) {
    await loadingTask.destroy().catch(() => undefined);
    const name = error.name;
    if (name === 'PasswordException')
      throw new ExtractionError('This PDF is password-protected. Remove the password and upload it again.');
    throw new ExtractionError('This PDF could not be read. It may be damaged.');
  }

  const slides = [];
  try {
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      const lines = toLines(content.items.filter((item) => 'str' in item));
      const operators = await page.getOperatorList();
      const hasImages = operators.fnArray.some((fn) => IMAGE_OPS.has(fn));

      // The title is the largest text near the top of the page.
      const largest = Math.max(0, ...lines.slice(0, 4).map((line) => line.size));
      const titleIndex = lines.findIndex((line, index) => index < 4 && line.size === largest && largest > 0);
      const title = titleIndex >= 0 && lines.length > 1 ? lines[titleIndex].text.slice(0, 300) : '';
      const body = lines.filter((_line, index) => index !== titleIndex || !title);

      slides.push({
        slideNumber: pageNumber,
        title,
        text: lines.map((line) => line.text).join('\n'),
        bullets: bulletsFromLines(body),
        notes: '',
        formulas: [],
        tables: [],
        images: [],
        hasImages,
      });
      page.cleanup();
    }
  } finally {
    await loadingTask.destroy();
  }

  return { slides, warnings: [] };
}
