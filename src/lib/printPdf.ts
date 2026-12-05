import { PDFDocument, degrees, rgb } from 'pdf-lib';
import type { PageDim, Sheet } from './layout';
import type { PdfSource } from './pdfFiles';
import type { PageRef } from './pdfOps';

export type PrintPdfOptions = {
  /** Draw a thin grey outline around each page, handy for cutting. */
  borders: boolean;
  /** Turn every back-side sheet (2nd, 4th, ...) upside down. Only meaningful for two-sided printing. */
  rotateBacks: boolean;
};

const normRotation = (angle: number) => ((Math.round(angle / 90) * 90) % 360 + 360) % 360;

/** Size of every page as displayed (so a page stored with a 90 degree turn reports its turned size). */
export async function readPageDims(bytes: Uint8Array): Promise<PageDim[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => {
    const { width, height } = page.getSize();
    const turned = normRotation(page.getRotation().angle) % 180 !== 0;
    return turned ? { w: height, h: width } : { w: width, h: height };
  });
}

/** Where to anchor an embedded page so that, after turning it by `rot`, it fills a box whose bottom-left is (px, py). */
function anchor(rot: number, px: number, py: number, nativeW: number, nativeH: number) {
  switch (rot) {
    case 90:
      return { x: px, y: py + nativeW };
    case 180:
      return { x: px + nativeW, y: py + nativeH };
    case 270:
      return { x: px + nativeH, y: py };
    default:
      return { x: px, y: py };
  }
}

/**
 * Builds the print-ready PDF. `arranged` is the page list in the order the person set up
 * (possibly from several files, with their own rotations). Each placement in `sheets`
 * points at a position in that list.
 */
export async function buildPrintPdf(
  sources: PdfSource[],
  arranged: PageRef[],
  sheets: Sheet[],
  opts: PrintPdfOptions,
): Promise<Uint8Array> {
  const out = await PDFDocument.create();
  const sourceById = new Map(sources.map((s) => [s.id, s]));
  const docs = new Map<string, PDFDocument>();

  // Embed the pages we need, one call per source file.
  const wanted = new Map<string, number[]>(); // fileId -> arranged positions
  for (const sheet of sheets) {
    for (const p of sheet.placements) {
      const fileId = arranged[p.page].fileId;
      wanted.set(fileId, [...(wanted.get(fileId) ?? []), p.page]);
    }
  }
  const embeddedAt = new Map<number, Awaited<ReturnType<PDFDocument['embedPdf']>>[number]>();
  const turnAt = new Map<number, number>(); // arranged position -> total clockwise turn in degrees
  for (const [fileId, positions] of wanted) {
    const source = sourceById.get(fileId);
    if (!source) throw new Error('A source file is missing.');
    const doc = await PDFDocument.load(source.bytes);
    docs.set(fileId, doc);
    const pageIndexes = positions.map((pos) => arranged[pos].pageIndex);
    const embedded = await out.embedPdf(doc, pageIndexes);
    positions.forEach((pos, i) => {
      embeddedAt.set(pos, embedded[i]);
      const own = normRotation(doc.getPage(pageIndexes[i]).getRotation().angle);
      turnAt.set(pos, (own + arranged[pos].rotation) % 360);
    });
  }

  for (const sheet of sheets) {
    const page = out.addPage([sheet.width, sheet.height]);
    for (const p of sheet.placements) {
      const emb = embeddedAt.get(p.page)!;
      const rot = turnAt.get(p.page)!;
      const turned = rot % 180 !== 0;
      const scale = p.w / (turned ? emb.height : emb.width);

      // Placement uses a top-left origin. PDF uses bottom-left.
      const px = p.x;
      const py = sheet.height - (p.y + p.h);
      const at = anchor(rot, px, py, emb.width * scale, emb.height * scale);
      page.drawPage(emb, { x: at.x, y: at.y, xScale: scale, yScale: scale, rotate: degrees(-rot) });

      if (opts.borders) {
        const line = { thickness: 0.5, color: rgb(0.55, 0.55, 0.55) };
        const l = px;
        const r = px + p.w;
        const b = py;
        const t = py + p.h;
        page.drawLine({ start: { x: l, y: b }, end: { x: r, y: b }, ...line });
        page.drawLine({ start: { x: r, y: b }, end: { x: r, y: t }, ...line });
        page.drawLine({ start: { x: r, y: t }, end: { x: l, y: t }, ...line });
        page.drawLine({ start: { x: l, y: t }, end: { x: l, y: b }, ...line });
      }
    }
    if (opts.rotateBacks && sheet.index % 2 === 1) page.setRotation(degrees(180));
  }
  return out.save();
}
