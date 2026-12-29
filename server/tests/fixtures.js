import { randomBytes } from 'node:crypto';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { strToU8, zipSync } from 'fflate';

/** Minimal byte sequences that pass (or deliberately fail) content sniffing. */

export function pdfBytes(label = randomBytes(8).toString('hex'), padTo = 0) {
  const body = Buffer.from(`%PDF-1.7\n% ${label}\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n`);
  return padTo > body.length ? Buffer.concat([body, Buffer.alloc(padTo - body.length, 0x20)]) : body;
}

export function pptxBytes(label = randomBytes(8).toString('hex')) {
  return Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    Buffer.from(`....[Content_Types].xml....ppt/presentation.xml....ppt/slides/slide1.xml ${label}`),
  ]);
}

export function plainZipBytes() {
  return Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from('....word/document.xml....')]);
}

export function legacyPptBytes() {
  return Buffer.concat([Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]), randomBytes(64)]);
}

export function exeBytes() {
  return Buffer.concat([Buffer.from('MZ'), randomBytes(128)]);
}

// ─── Real documents for extraction / processing tests ─────────────────────

/** A real PDF: each page has a large title and smaller body lines. Empty pages simulate scans. */
export async function realPdf(pages) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  for (const page of pages) {
    const p = pdf.addPage([720, 540]);
    let y = 480;
    if (page.title) {
      p.drawText(page.title, { x: 50, y, size: 28, font });
      y -= 50;
    }
    for (const line of page.lines ?? []) {
      const indent = line.startsWith('  ') ? 90 : 60;
      p.drawText(line.trim(), { x: indent, y, size: 16, font });
      y -= 28;
    }
  }
  return Buffer.from(await pdf.save());
}

const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** A PNG-signed blob large enough to be sent to (fake) vision. */
export function pngBytes(size = 6000) {
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), randomBytes(size)]);
}

/** A structurally real .pptx package (what PowerPoint writes, minus themes/layouts). */
export function realPptx(slides, { reverseOrder = false } = {}) {
  const files = {};
  const ns =
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:a14="http://schemas.microsoft.com/office/drawing/2010/main" xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006"';
  const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

  files['[Content_Types].xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="png" ContentType="image/png"/><Default Extension="xml" ContentType="application/xml"/></Types>`,
  );

  // Slide files are named in one order but listed in another, to test ordering.
  const order = slides.map((_s, i) => i);
  const fileNumber = (i) => (reverseOrder ? slides.length - i : i + 1);

  files['ppt/presentation.xml'] = strToU8(
    `<?xml version="1.0"?><p:presentation ${ns}><p:sldIdLst>${order.map((i) => `<p:sldId id="${256 + i}" r:id="rId${i + 10}"/>`).join('')}</p:sldIdLst></p:presentation>`,
  );
  files['ppt/_rels/presentation.xml.rels'] = strToU8(
    `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${order.map((i) => `<Relationship Id="rId${i + 10}" Type="${rel}/slide" Target="slides/slide${fileNumber(i)}.xml"/>`).join('')}</Relationships>`,
  );

  slides.forEach((slide, i) => {
    const n = fileNumber(i);
    const rels = [];
    const shapes = [];
    // Body placed above the title in XML but lower on the slide: reading order must follow position.
    if (slide.bullets?.length) {
      shapes.push(
        `<p:sp><p:nvSpPr><p:cNvPr id="3" name="Body"/><p:cNvSpPr/><p:nvPr><p:ph idx="1"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="500000" y="1600000"/></a:xfrm></p:spPr><p:txBody>${slide.bullets
          .map((b) => `<a:p><a:pPr lvl="${b.level ?? 0}"/><a:r><a:t>${esc(b.text)}</a:t></a:r></a:p>`)
          .join('')}</p:txBody></p:sp>`,
      );
    }
    if (slide.title) {
      shapes.push(
        `<p:sp><p:nvSpPr><p:cNvPr id="2" name="Title"/><p:cNvSpPr/><p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="500000" y="300000"/></a:xfrm></p:spPr><p:txBody><a:p><a:r><a:t>${esc(slide.title)}</a:t></a:r></a:p></p:txBody></p:sp>`,
      );
    }
    if (slide.formula) {
      shapes.push(
        `<mc:AlternateContent><mc:Choice Requires="a14"><p:sp><p:nvSpPr><p:cNvPr id="5" name="Eq"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="500000" y="4000000"/></a:xfrm></p:spPr><p:txBody><a:p><a14:m><m:oMathPara><m:oMath>${slide.formula
          .split(' ')
          .map((t) => `<m:r><m:t>${esc(t)}</m:t></m:r>`)
          .join('')}</m:oMath></m:oMathPara></a14:m></a:p></p:txBody></p:sp></mc:Choice></mc:AlternateContent>`,
      );
    }
    if (slide.table) {
      shapes.push(
        `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Table"/><p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="500000" y="3000000"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl>${slide.table
          .map(
            (row) =>
              `<a:tr>${row.map((cell) => `<a:tc><a:txBody><a:p><a:r><a:t>${esc(cell)}</a:t></a:r></a:p></a:txBody></a:tc>`).join('')}</a:tr>`,
          )
          .join('')}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`,
      );
    }
    if (slide.image) {
      rels.push(`<Relationship Id="rIdImg" Type="${rel}/image" Target="../media/image${n}.png"/>`);
      files[`ppt/media/image${n}.png`] = pngBytes();
      shapes.push(
        `<p:pic><p:nvPicPr><p:cNvPr id="6" name="Picture"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rIdImg"/></p:blipFill><p:spPr><a:xfrm><a:off x="5000000" y="1600000"/></a:xfrm></p:spPr></p:pic>`,
      );
    }
    if (slide.notes) {
      rels.push(`<Relationship Id="rIdNotes" Type="${rel}/notesSlide" Target="../notesSlides/notesSlide${n}.xml"/>`);
      files[`ppt/notesSlides/notesSlide${n}.xml`] = strToU8(
        `<?xml version="1.0"?><p:notes ${ns}><p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image"/><p:cNvSpPr/><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr></p:sp><p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes"/><p:cNvSpPr/><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:txBody><a:p><a:r><a:t>${esc(slide.notes)}</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:notes>`,
      );
    }
    files[`ppt/slides/slide${n}.xml`] = strToU8(
      `<?xml version="1.0"?><p:sld ${ns}><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>${shapes.join('')}</p:spTree></p:cSld></p:sld>`,
    );
    files[`ppt/slides/_rels/slide${n}.xml.rels`] = strToU8(
      `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels.join('')}</Relationships>`,
    );
  });
  return Buffer.from(zipSync(files));
}
