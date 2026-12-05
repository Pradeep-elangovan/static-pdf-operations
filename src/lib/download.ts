/** Saves bytes as a file through the browser. Nothing is sent anywhere. */
export function saveFile(bytes: Uint8Array, filename: string, mime: string) {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const savePdf = (bytes: Uint8Array, filename: string) => saveFile(bytes, filename, 'application/pdf');
export const saveZip = (bytes: Uint8Array, filename: string) => saveFile(bytes, filename, 'application/zip');
