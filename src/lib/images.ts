import { PDFDocument } from 'pdf-lib';

export type PageSize = 'fit' | 'a4' | 'letter';
export type ImageItem = { id: string; file: File; url: string; rotation: number };
export type ImageOptions = { pageSize: PageSize; margin: number };

const SIZES = { a4: [595.28, 841.89], letter: [612, 792] } as const;

/** Reads the EXIF orientation tag (1 to 8) from JPEG bytes. Returns 1 when absent. */
function jpegOrientation(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  let o = 2;
  while (o + 4 < b.length && b[o] === 0xff) {
    const marker = b[o + 1];
    const len = (b[o + 2] << 8) | b[o + 3];
    // APP1 "Exif"
    if (marker === 0xe1 && b[o + 4] === 0x45 && b[o + 5] === 0x78) {
      const t = o + 10;
      const le = b[t] === 0x49;
      const u16 = (p: number) => (le ? b[p] | (b[p + 1] << 8) : (b[p] << 8) | b[p + 1]);
      const u32 = (p: number) =>
        le
          ? (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0
          : ((b[p] << 24) | (b[p + 1] << 16) | (b[p + 2] << 8) | b[p + 3]) >>> 0;
      const ifd = t + u32(t + 4);
      const n = u16(ifd);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (u16(e) === 0x0112) return u16(e + 8);
      }
      return 1;
    }
    o += 2 + len;
  }
  return 1;
}

type Prepared = { kind: 'jpg' | 'png'; bytes: Uint8Array };

/** JPEG and PNG are embedded untouched when possible. Everything else is redrawn on a canvas. */
async function prepareImage(file: File, rotation: number): Promise<Prepared> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isJpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name);
  const isPng = file.type === 'image/png' || /\.png$/i.test(file.name);
  const orientation = isJpeg ? jpegOrientation(bytes) : 1;

  if (rotation === 0 && isJpeg && orientation === 1) return { kind: 'jpg', bytes };
  if (rotation === 0 && isPng) return { kind: 'png', bytes };

  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const swap = rotation % 180 !== 0;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? bmp.height : bmp.width;
  canvas.height = swap ? bmp.width : bmp.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not process the image.');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((rotation * Math.PI) / 180);
  ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
  bmp.close();

  const asPng = !isJpeg; // PNG and WebP may have transparency
  const blob = await new Promise<Blob | null>((res) =>
    canvas.toBlob(res, asPng ? 'image/png' : 'image/jpeg', 0.92),
  );
  if (!blob) throw new Error(`${file.name} could not be converted.`);
  return { kind: asPng ? 'png' : 'jpg', bytes: new Uint8Array(await blob.arrayBuffer()) };
}

/** One image per page, in the order given. */
export async function imagesToPdf(items: ImageItem[], opts: ImageOptions): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  for (const item of items) {
    const prepared = await prepareImage(item.file, item.rotation);
    const img = prepared.kind === 'jpg' ? await pdf.embedJpg(prepared.bytes) : await pdf.embedPng(prepared.bytes);
    const m = opts.margin;

    if (opts.pageSize === 'fit') {
      const w = img.width * 0.75; // pixels to points
      const h = img.height * 0.75;
      const page = pdf.addPage([w + 2 * m, h + 2 * m]);
      page.drawImage(img, { x: m, y: m, width: w, height: h });
    } else {
      const [pw, ph] = SIZES[opts.pageSize];
      const landscape = img.width > img.height;
      const pageW = landscape ? ph : pw;
      const pageH = landscape ? pw : ph;
      const scale = Math.min((pageW - 2 * m) / img.width, (pageH - 2 * m) / img.height);
      const w = img.width * scale;
      const h = img.height * scale;
      const page = pdf.addPage([pageW, pageH]);
      page.drawImage(img, { x: (pageW - w) / 2, y: (pageH - h) / 2, width: w, height: h });
    }
  }
  return pdf.save();
}
