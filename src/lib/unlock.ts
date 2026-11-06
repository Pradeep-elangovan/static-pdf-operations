import createQpdf from '@neslinesli93/qpdf-wasm';
import wasmUrl from '@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url';

/**
 * Removes encryption from a PDF with qpdf (compiled to WebAssembly, runs in this tab).
 * Pages are not re-rendered, so text and quality are unchanged.
 * Throws if the password is wrong. A fresh module is created per call because an
 * Emscripten module is not reusable after the program exits.
 */
export async function decryptPdf(bytes: Uint8Array, password: string): Promise<Uint8Array> {
  const qpdf = await createQpdf({
    locateFile: () => wasmUrl,
    noInitialRun: true,
    print: () => {},
    printErr: () => {},
  });
  qpdf.FS.writeFile('/in.pdf', bytes);
  try {
    qpdf.callMain([`--password=${password}`, '--decrypt', '/in.pdf', '/out.pdf']);
  } catch {
    // Emscripten throws on a non-zero exit. Whether it worked is decided by the output file below.
  }
  try {
    const out = qpdf.FS.readFile('/out.pdf');
    if (out.length === 0) throw new Error('empty');
    return out;
  } catch {
    throw new Error('Wrong password or unreadable file.');
  }
}
