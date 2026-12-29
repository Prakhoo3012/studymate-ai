export class ExtractionError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ExtractionError';
  }
}

const BULLET = /^\s*([•●○◦▪■□►▶✓✔\-–—*]|\(?\d{1,2}[.)]|\(?[a-z][.)])\s+/i;

/** Split a slide's lines into a title guess and bullet points. */
export function bulletsFromLines(lines) {
  const indents = [...new Set(lines.map((line) => Math.round(line.indent / 10)))].sort((a, b) => a - b);
  return lines
    .filter((line) => line.text.trim().length > 0)
    .map((line) => ({
      text: line.text.replace(BULLET, '').trim(),
      level: Math.min(indents.indexOf(Math.round(line.indent / 10)), 4),
    }));
}
