import { useState } from 'react';
import { openPdf, type PdfSource } from '../lib/pdfFiles';
import { savePdf } from '../lib/download';
import { useAskPassword } from '../password';
import { FilePicker } from './FilePicker';

export function UnlockTool() {
  const ask = useAskPassword();
  const [source, setSource] = useState<PdfSource | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async (files: File[]) => {
    setBusy(true);
    setError('');
    setSource(null);
    try {
      const src = await openPdf(files[0], ask);
      if (src) setSource(src);
      else setError(`${files[0].name} was skipped.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="unlock-title">
      <h2 id="unlock-title">Remove a password</h2>
      <p className="lead">
        Enter the password once and save a copy of the PDF that opens without one. Use this for files you are
        allowed to open.
      </p>

      <FilePicker kind="pdf" label="Drop a protected PDF here" disabled={busy} onFiles={load} />
      {busy && <p className="hint">Working…</p>}

      {source && (
        <>
          <p className="file-line">
            <strong className="filename">{source.name}</strong>
            <span className="hint">{source.pageCount} pages</span>
          </p>
          {source.wasEncrypted ? (
            <p>The password is removed. Save the copy below.</p>
          ) : (
            <p>This file has no password, so there is nothing to remove.</p>
          )}
          <div className="row">
            {source.wasEncrypted && (
              <button
                type="button"
                onClick={() => savePdf(source.bytes, `${source.name.replace(/\.pdf$/i, '')}-unlocked.pdf`)}
              >
                Save unlocked PDF
              </button>
            )}
            <button type="button" className="ghost" onClick={() => setSource(null)}>
              Clear
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
