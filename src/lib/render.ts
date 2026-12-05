import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const docs = new Map<string, Promise<pdfjs.PDFDocumentProxy>>();
const thumbs = new Map<string, string>(); // `${fileId}:${pageIndex}` -> blob URL
let queue: Promise<unknown> = Promise.resolve();

function open(fileId: string, bytes: Uint8Array) {
  let doc = docs.get(fileId);
  if (!doc) {
    doc = pdfjs.getDocument({ data: bytes.slice() }).promise; // pdf.js takes ownership of the buffer
    docs.set(fileId, doc);
  }
  return doc;
}

/** Small preview of one page (without any rotation the person added). Rendered one at a time. */
export function thumbnail(fileId: string, bytes: Uint8Array, pageIndex: number, size = 280): Promise<string> {
  const key = `${fileId}:${pageIndex}:${size}`;
  const hit = thumbs.get(key);
  if (hit) return Promise.resolve(hit);

  const job = queue.then(async () => {
    const again = thumbs.get(key);
    if (again) return again;
    const doc = await open(fileId, bytes);
    const page = await doc.getPage(pageIndex + 1);
    const base = page.getViewport({ scale: 1 });
    const scale = size / Math.max(base.width, base.height);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable.');
    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Preview failed.');
    const url = URL.createObjectURL(blob);
    thumbs.set(key, url);
    return url;
  });
  queue = job.catch(() => {});
  return job;
}

/** Frees the previews and the pdf.js document for a file that was removed. */
export function releaseFile(fileId: string) {
  for (const [key, url] of thumbs) {
    if (key.startsWith(`${fileId}:`)) {
      URL.revokeObjectURL(url);
      thumbs.delete(key);
    }
  }
  const doc = docs.get(fileId);
  docs.delete(fileId);
  doc?.then((d) => d.destroy()).catch(() => {});
}
