import { PDFDocument } from 'pdf-lib';
import { decryptPdf } from './unlock';

export type PdfSource = {
  id: string;
  name: string;
  bytes: Uint8Array; // already decrypted if it was protected
  pageCount: number;
  wasEncrypted: boolean;
};

/** Resolves with the password, or null if the person skips this file. */
export type PasswordAsker = (fileName: string, retry: boolean) => Promise<string | null>;

let counter = 0;
export const newId = () => `${Date.now().toString(36)}-${(counter++).toString(36)}`;

const isEncryptedError = (e: unknown) => e instanceof Error && /encrypt/i.test(`${e.name} ${e.message}`);

/** Reads a PDF file. Protected files are unlocked, asking for a password when needed. */
export async function openPdf(file: File, ask: PasswordAsker): Promise<PdfSource | null> {
  let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
  let wasEncrypted = false;

  try {
    const doc = await PDFDocument.load(bytes);
    return { id: newId(), name: file.name, bytes, pageCount: doc.getPageCount(), wasEncrypted };
  } catch (e) {
    if (!isEncryptedError(e)) throw new Error(`${file.name} is not a readable PDF.`);
  }

  wasEncrypted = true;
  let password = ''; // many files are only restricted, not locked, so try an empty password first
  let retry = false;
  for (;;) {
    try {
      bytes = await decryptPdf(bytes, password);
      break;
    } catch {
      const next = await ask(file.name, retry);
      if (next === null) return null;
      password = next;
      retry = true;
    }
  }

  const doc = await PDFDocument.load(bytes);
  return { id: newId(), name: file.name, bytes, pageCount: doc.getPageCount(), wasEncrypted };
}
