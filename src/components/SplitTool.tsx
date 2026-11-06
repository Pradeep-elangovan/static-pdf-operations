import { useMemo, useState } from 'react';
import { openPdf, type PdfSource } from '../lib/pdfFiles';
import { chunkEvery, parseRanges, splitPdf, zipFiles, type RangePart } from '../lib/pdfOps';
import { releaseFile } from '../lib/render';
import { savePdf, saveZip } from '../lib/download';
import { useAskPassword } from '../password';
import { FilePicker } from './FilePicker';

type Mode = 'ranges' | 'every' | 'each';

export function SplitTool() {
  const ask = useAskPassword();
  const [source, setSource] = useState<PdfSource | null>(null);
  const [mode, setMode] = useState<Mode>('ranges');
  const [ranges, setRanges] = useState('');
  const [every, setEvery] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const plan = useMemo<{ parts: RangePart[]; problem: string }>(() => {
    if (!source) return { parts: [], problem: '' };
    try {
      if (mode === 'ranges') {
        return ranges.trim() ? { parts: parseRanges(ranges, source.pageCount), problem: '' } : { parts: [], problem: '' };
      }
      return { parts: chunkEvery(mode === 'each' ? 1 : every, source.pageCount), problem: '' };
    } catch (e) {
      return { parts: [], problem: e instanceof Error ? e.message : 'Check the page numbers.' };
    }
  }, [source, mode, ranges, every]);

  const load = async (files: File[]) => {
    setBusy(true);
    setError('');
    try {
      const src = await openPdf(files[0], ask);
      if (src) {
        if (source) releaseFile(source.id);
        setSource(src);
      } else {
        setError(`${files[0].name} was skipped.`);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read the file.');
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (!source || plan.parts.length === 0) return;
    setBusy(true);
    setError('');
    try {
      const files = await splitPdf(source, plan.parts);
      const base = source.name.replace(/\.pdf$/i, '');
      if (files.length === 1) savePdf(files[0].bytes, files[0].name);
      else saveZip(zipFiles(files), `${base}-split.zip`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not split the file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="split-title">
      <h2 id="split-title">Split a PDF</h2>
      <p className="lead">Cut one PDF into several. Multiple files are saved together as a zip.</p>

      <FilePicker kind="pdf" label="Drop a PDF here" disabled={busy} onFiles={load} />

      {source && (
        <>
          <p className="file-line">
            <strong className="filename">{source.name}</strong>
            <span className="hint">{source.pageCount} pages</span>
          </p>

          <fieldset>
            <legend>How to split</legend>
            <label className="radio">
              <input type="radio" name="split-mode" checked={mode === 'ranges'} onChange={() => setMode('ranges')} />
              By page ranges
            </label>
            <label className="radio">
              <input type="radio" name="split-mode" checked={mode === 'every'} onChange={() => setMode('every')} />
              Every N pages
            </label>
            <label className="radio">
              <input type="radio" name="split-mode" checked={mode === 'each'} onChange={() => setMode('each')} />
              One file per page
            </label>
          </fieldset>

          {mode === 'ranges' && (
            <div>
              <label htmlFor="split-ranges">Pages (each range becomes its own file)</label>
              <input
                id="split-ranges"
                type="text"
                inputMode="numeric"
                placeholder="1-3, 5, 7-9"
                value={ranges}
                onChange={(e) => setRanges(e.target.value)}
              />
            </div>
          )}
          {mode === 'every' && (
            <div>
              <label htmlFor="split-every">Pages per file</label>
              <input
                id="split-every"
                type="number"
                min={1}
                max={source.pageCount}
                value={every}
                onChange={(e) => setEvery(Number(e.target.value))}
              />
            </div>
          )}

          {plan.problem && (
            <p className="error" role="alert">
              {plan.problem}
            </p>
          )}
          {plan.parts.length > 0 && (
            <p className="hint">
              Will create {plan.parts.length} {plan.parts.length === 1 ? 'file' : 'files'}: pages{' '}
              {plan.parts.map((p) => p.label).join(', ')}.
            </p>
          )}

          <div className="row">
            <button type="button" onClick={run} disabled={busy || plan.parts.length === 0}>
              {busy ? 'Working…' : 'Split and save'}
            </button>
            <button
              type="button"
              className="ghost"
              disabled={busy}
              onClick={() => {
                releaseFile(source.id);
                setSource(null);
                setRanges('');
                setError('');
              }}
            >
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
