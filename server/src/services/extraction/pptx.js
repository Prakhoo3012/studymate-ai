import { XMLParser } from 'fast-xml-parser';
import { unzipSync } from 'fflate';
import path from 'node:path';
import { ExtractionError } from './types.js';

// Guards against zip bombs: limits on what we are willing to decompress.
const MAX_ENTRY_BYTES = 60 * 1024 * 1024;
const MAX_TOTAL_BYTES = 400 * 1024 * 1024;

const IMAGE_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
};

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  // Keep text exactly; numbers such as "0.5" must not become 0.5.
  parseTagValue: false,
  trimValues: false,
  processEntities: true,
  isArray: (name) =>
    [
      'p:sp',
      'p:pic',
      'p:grpSp',
      'p:graphicFrame',
      'p:cxnSp',
      'a:p',
      'a:r',
      'a:fld',
      'a:br',
      'a:tr',
      'a:tc',
      'Relationship',
      'p:sldId',
      'mc:AlternateContent',
    ].includes(name),
});

function textOf(value) {
  if (value === undefined || value === null) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && '#text' in value) return String(value['#text']);
  return '';
}

/** Collect every value stored under `key`, anywhere below `node`. */
function collect(node, key, out = []) {
  if (!node || typeof node !== 'object') return out;
  if (Array.isArray(node)) {
    for (const child of node) collect(child, key, out);
    return out;
  }
  for (const [name, child] of Object.entries(node)) {
    if (name === key) {
      if (Array.isArray(child)) out.push(...child);
      else out.push(child);
    }
    if (typeof child === 'object') collect(child, key, out);
  }
  return out;
}

function paragraphText(paragraph) {
  const runs = [...(paragraph['a:r'] ?? []), ...(paragraph['a:fld'] ?? [])];
  return runs
    .map((run) => textOf(run['a:t']))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

function mathText(node) {
  return collect(node, 'm:oMath')
    .map((math) => collect(math, 'm:t').map(textOf).join('').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function offset(shape) {
  const off =
    shape?.['p:spPr']?.['a:xfrm']?.['a:off'] ??
    shape?.['p:xfrm']?.['a:off'] ??
    shape?.['p:grpSpPr']?.['a:xfrm']?.['a:off'];
  return { x: Number(off?.['@x'] ?? 0), y: Number(off?.['@y'] ?? 0) };
}

function relsFor(files, partPath) {
  const relsPath = path.posix.join(path.posix.dirname(partPath), '_rels', `${path.posix.basename(partPath)}.rels`);
  const xml = files[relsPath];
  const map = new Map();
  if (!xml) return map;
  const parsed = parser.parse(Buffer.from(xml).toString('utf8'));
  for (const rel of parsed?.Relationships?.Relationship ?? []) {
    if (rel['@TargetMode'] === 'External') continue;
    map.set(rel['@Id'], {
      target: path.posix.normalize(path.posix.join(path.posix.dirname(partPath), rel['@Target'])),
      type: String(rel['@Type'] ?? ''),
    });
  }
  return map;
}

/** Walk the shape tree (including groups) collecting text shapes, tables and pictures. */
function walkShapes(tree, sink) {
  for (const shape of tree['p:sp'] ?? []) {
    const placeholder = shape?.['p:nvSpPr']?.['p:nvPr']?.['p:ph'];
    const isTitle = ['title', 'ctrTitle'].includes(placeholder?.['@type']);
    const paragraphs = (shape?.['p:txBody']?.['a:p'] ?? [])
      .map((p) => ({ text: paragraphText(p), level: Number(p?.['a:pPr']?.['@lvl'] ?? 0) }))
      .filter((p) => p.text);
    if (paragraphs.length) sink.texts.push({ ...offset(shape), isTitle, paragraphs });
  }
  for (const frame of tree['p:graphicFrame'] ?? []) {
    for (const table of collect(frame, 'a:tbl')) {
      const rows = (table['a:tr'] ?? []).map((row) =>
        (row['a:tc'] ?? []).map((cell) =>
          (cell?.['a:txBody']?.['a:p'] ?? []).map(paragraphText).join(' ').replace(/\|/g, '\\|'),
        ),
      );
      if (rows.length) {
        const width = Math.max(...rows.map((r) => r.length));
        const line = (cells) => `| ${Array.from({ length: width }, (_v, i) => cells[i] ?? '').join(' | ')} |`;
        sink.tables.push([line(rows[0]), `|${' --- |'.repeat(width)}`, ...rows.slice(1).map(line)].join('\n'));
      }
    }
  }
  for (const pic of tree['p:pic'] ?? []) {
    const embed = pic?.['p:blipFill']?.['a:blip']?.['@r:embed'];
    if (embed) sink.picRels.push(embed);
  }
  for (const group of tree['p:grpSp'] ?? []) walkShapes(group, sink);
}

export function extractPptx(buffer) {
  let total = 0;
  let files;
  try {
    files = unzipSync(new Uint8Array(buffer), {
      filter: (file) => {
        if (file.originalSize > MAX_ENTRY_BYTES)
          throw new ExtractionError('This PowerPoint file contains an unusually large part and was rejected.');
        total += file.originalSize;
        if (total > MAX_TOTAL_BYTES)
          throw new ExtractionError('This PowerPoint file expands to an unsafe size and was rejected.');
        return file.name.startsWith('ppt/') || file.name === '[Content_Types].xml';
      },
    });
  } catch (error) {
    if (error instanceof ExtractionError) throw error;
    throw new ExtractionError('This PowerPoint file could not be opened. It may be damaged.');
  }

  const read = (name) => (files[name] ? parser.parse(Buffer.from(files[name]).toString('utf8')) : null);
  const presentation = read('ppt/presentation.xml');
  if (!presentation) throw new ExtractionError('This file is not a valid PowerPoint presentation.');

  const presentationRels = relsFor(files, 'ppt/presentation.xml');
  const slideIds = presentation?.['p:presentation']?.['p:sldIdLst']?.['p:sldId'] ?? [];
  const slidePaths = slideIds
    .map((id) => presentationRels.get(id['@r:id'])?.target)
    .filter((target) => Boolean(target && files[target]));

  const warnings = [];
  let skippedImages = 0;

  const slides = slidePaths.map((slidePath, index) => {
    const xml = read(slidePath);
    const tree = xml?.['p:sld']?.['p:cSld']?.['p:spTree'] ?? {};
    const sink = { texts: [], tables: [], picRels: [] };
    walkShapes(tree, sink);
    // Reading order: top to bottom, then left to right.
    sink.texts.sort((a, b) => a.y - b.y || a.x - b.x);

    const titleShape = sink.texts.find((shape) => shape.isTitle);
    const title = titleShape
      ? titleShape.paragraphs
          .map((p) => p.text)
          .join(' ')
          .slice(0, 300)
      : '';
    const bullets = sink.texts.filter((shape) => shape !== titleShape).flatMap((shape) => shape.paragraphs);

    const rels = relsFor(files, slidePath);

    // SmartArt diagrams keep their text in separate diagram data parts.
    const smartArt = [];
    for (const rel of rels.values()) {
      if (rel.type.endsWith('/diagramData') && files[rel.target]) {
        smartArt.push(
          ...collect(read(rel.target), 'a:t')
            .map(textOf)
            .map((t) => t.trim())
            .filter(Boolean),
        );
      }
    }

    let notes = '';
    const notesRel = [...rels.values()].find((rel) => rel.type.endsWith('/notesSlide'));
    if (notesRel && files[notesRel.target]) {
      const notesTree = read(notesRel.target)?.['p:notes']?.['p:cSld']?.['p:spTree'] ?? {};
      notes = (notesTree['p:sp'] ?? [])
        .filter((shape) => shape?.['p:nvSpPr']?.['p:nvPr']?.['p:ph']?.['@type'] === 'body')
        .flatMap((shape) => (shape?.['p:txBody']?.['a:p'] ?? []).map(paragraphText))
        .filter(Boolean)
        .join('\n');
    }

    const images = [];
    for (const relId of sink.picRels) {
      const target = rels.get(relId)?.target;
      if (!target || !files[target]) continue;
      const extension = path.posix.extname(target).toLowerCase();
      const contentType = IMAGE_TYPES[extension];
      if (!contentType) {
        skippedImages += 1; // EMF/WMF/TIFF: not displayable in browsers
        continue;
      }
      images.push({ data: Buffer.from(files[target]), contentType, extension });
    }

    const formulas = mathText(xml);
    const allBullets = [...bullets, ...smartArt.map((text) => ({ text, level: 1 }))];
    return {
      slideNumber: index + 1,
      title,
      text: [title, ...allBullets.map((b) => b.text), ...sink.tables].filter(Boolean).join('\n'),
      bullets: allBullets,
      notes,
      formulas,
      tables: sink.tables,
      images,
      hasImages: sink.picRels.length > 0,
    };
  });

  if (slides.length === 0) throw new ExtractionError('This presentation has no slides.');
  if (skippedImages > 0) {
    warnings.push(`${skippedImages} image(s) use formats browsers cannot show (such as EMF/WMF) and were skipped.`);
  }
  return { slides, warnings };
}
