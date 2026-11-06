import { PDFDocument, degrees } from 'pdf-lib';
import { zipSync } from 'fflate';
import type { PdfSource } from './pdfFiles';

export type PageRef = { uid: string; fileId: string; pageIndex: number; rotation: number };

/** Builds one PDF from pages taken from one or more sources, in the given order. */
export async function buildPdf(sources: PdfSource[], pages: PageRef[]): Promise<Uint8Array> {
  const byId = new Map(sources.map((s) => [s.id, s]));
  const loaded = new Map<string, PDFDocument>();
  const out = await PDFDocument.create();

  // Copy runs of consecutive pages from the same file together so shared resources are copied once.
  let i = 0;
  while (i < pages.length) {
    const fileId = pages[i].fileId;
    let j = i;
    while (j < pages.length && pages[j].fileId === fileId) j++;
    const run = pages.slice(i, j);

    let src = loaded.get(fileId);
    if (!src) {
      const source = byId.get(fileId);
      if (!source) throw new Error('A source file is missing.');
      src = await PDFDocument.load(source.bytes);
      loaded.set(fileId, src);
    }
    const copied = await out.copyPages(src, run.map((p) => p.pageIndex));
    copied.forEach((page, k) => {
      const extra = run[k].rotation;
      if (extra) page.setRotation(degrees((page.getRotation().angle + extra) % 360));
      out.addPage(page);
    });
    i = j;
  }
  return out.save();
}

export type RangePart = { label: string; indices: number[] };

/** Parses "1-3, 5, 7-9" into separate parts (0-based indices). Throws a readable error. */
export function parseRanges(text: string, total: number): RangePart[] {
  const tokens = text.split(',').map((t) => t.trim()).filter(Boolean);
  if (tokens.length === 0) throw new Error('Enter at least one page or range, like 1-3, 5.');
  return tokens.map((token) => {
    const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(token);
    if (!m) throw new Error(`"${token}" is not a page or range.`);
    const a = Number(m[1]);
    const b = m[2] ? Number(m[2]) : a;
    if (a < 1 || b > total) throw new Error(`"${token}" is outside pages 1 to ${total}.`);
    if (a > b) throw new Error(`"${token}" goes backwards.`);
    const indices = Array.from({ length: b - a + 1 }, (_, k) => a - 1 + k);
    return { label: a === b ? `${a}` : `${a}-${b}`, indices };
  });
}

export function chunkEvery(n: number, total: number): RangePart[] {
  if (!Number.isInteger(n) || n < 1) throw new Error('Pages per file must be a whole number of 1 or more.');
  const parts: RangePart[] = [];
  for (let start = 0; start < total; start += n) {
    const end = Math.min(start + n, total);
    parts.push({
      label: end - start === 1 ? `${start + 1}` : `${start + 1}-${end}`,
      indices: Array.from({ length: end - start }, (_, k) => start + k),
    });
  }
  return parts;
}

export async function splitPdf(
  source: PdfSource,
  parts: RangePart[],
): Promise<{ name: string; bytes: Uint8Array }[]> {
  const base = source.name.replace(/\.pdf$/i, '');
  const results: { name: string; bytes: Uint8Array }[] = [];
  for (const part of parts) {
    const pages: PageRef[] = part.indices.map((pageIndex) => ({
      uid: `${pageIndex}`,
      fileId: source.id,
      pageIndex,
      rotation: 0,
    }));
    results.push({ name: `${base}-pages-${part.label}.pdf`, bytes: await buildPdf([source], pages) });
  }
  return results;
}

export function zipFiles(files: { name: string; bytes: Uint8Array }[]): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.name] = f.bytes;
  return zipSync(entries, { level: 0 }); // PDFs are already compressed
}
