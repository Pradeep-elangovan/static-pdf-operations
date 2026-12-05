import { useEffect, useMemo, useRef, useState } from 'react';
import { openPdf, type PdfSource } from '../lib/pdfFiles';
import { buildPdf, type PageRef } from '../lib/pdfOps';
import { releaseFile, thumbnail } from '../lib/render';
import { savePdf } from '../lib/download';
import { useAskPassword } from '../password';
import { FilePicker } from './FilePicker';
import { PrintLayoutPanel } from './PrintLayoutPanel';

function Thumb({ source, pageIndex, rotation }: { source: PdfSource; pageIndex: number; rotation: number }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    thumbnail(source.id, source.bytes, pageIndex)
      .then((u) => alive && setUrl(u))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [source, pageIndex]);

  return (
    <div className="thumb">
      {url ? (
        <img src={url} alt={`${source.name}, page ${pageIndex + 1}`} style={{ transform: `rotate(${rotation}deg)` }} />
      ) : (
        <span className="hint">{failed ? 'No preview' : 'Loading…'}</span>
      )}
    </div>
  );
}

export function OrganizeTool() {
  const ask = useAskPassword();
  const [sources, setSources] = useState<PdfSource[]>([]);
  const [pages, setPages] = useState<PageRef[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [printOpen, setPrintOpen] = useState(false);
  const dragUid = useRef<string | null>(null);

  const byId = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  const addFiles = async (files: File[]) => {
    setBusy(true);
    setError('');
    const problems: string[] = [];
    for (const file of files) {
      try {
        const src = await openPdf(file, ask);
        if (!src) {
          problems.push(`${file.name} was skipped.`);
          continue;
        }
        setSources((s) => [...s, src]);
        setPages((p) => [
          ...p,
          ...Array.from({ length: src.pageCount }, (_, i) => ({
            uid: `${src.id}-${i}`,
            fileId: src.id,
            pageIndex: i,
            rotation: 0,
          })),
        ]);
      } catch (e) {
        problems.push(e instanceof Error ? e.message : `${file.name} could not be read.`);
      }
    }
    setError(problems.join(' '));
    setBusy(false);
  };

  const removeFile = (id: string) => {
    releaseFile(id);
    setSources((s) => s.filter((x) => x.id !== id));
    setPages((p) => p.filter((x) => x.fileId !== id));
  };

  const clear = () => {
    sources.forEach((s) => releaseFile(s.id));
    setSources([]);
    setPages([]);
    setError('');
  };

  const move = (uid: string, delta: number) =>
    setPages((prev) => {
      const from = prev.findIndex((p) => p.uid === uid);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[from], next[to]] = [next[to], next[from]];
      return next;
    });

  const rotate = (uid: string) =>
    setPages((prev) => prev.map((p) => (p.uid === uid ? { ...p, rotation: (p.rotation + 90) % 360 } : p)));

  const removePage = (uid: string) => setPages((prev) => prev.filter((p) => p.uid !== uid));

  const dropOn = (targetUid: string) => {
    const dragged = dragUid.current;
    dragUid.current = null;
    if (!dragged || dragged === targetUid) return;
    setPages((prev) => {
      const item = prev.find((p) => p.uid === dragged);
      if (!item) return prev;
      const without = prev.filter((p) => p.uid !== dragged);
      const at = without.findIndex((p) => p.uid === targetUid);
      without.splice(at, 0, item);
      return without;
    });
  };

  const exportPdf = async () => {
    setBusy(true);
    setError('');
    try {
      const used = sources.filter((s) => pages.some((p) => p.fileId === s.id));
      const bytes = await buildPdf(used, pages);
      const name = used.length === 1 ? `${used[0].name.replace(/\.pdf$/i, '')}-edited.pdf` : 'merged.pdf';
      savePdf(bytes, name);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="organize-title">
      <h2 id="organize-title">Merge and rearrange</h2>
      <p className="lead">
        Add one or more PDFs, then drag pages into the order you want. Rotate or delete pages, and save the result
        as one PDF.
      </p>

      <FilePicker kind="pdf" multiple label="Drop PDF files here" disabled={busy} onFiles={addFiles} />
      {busy && <p className="hint">Working…</p>}

      {sources.length > 0 && (
        <ul className="chips" aria-label="Files added">
          {sources.map((s) => (
            <li key={s.id} className="chip">
              <span className="filename" title={s.name}>
                {s.name}
              </span>
              <span className="hint">{s.pageCount} p</span>
              <button type="button" className="ghost danger" onClick={() => removeFile(s.id)} aria-label={`Remove ${s.name}`}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}

      {pages.length > 0 && (
        <>
          <ol className="grid">
            {pages.map((p, i) => {
              const src = byId.get(p.fileId);
              if (!src) return null;
              return (
                <li
                  className="card draggable"
                  key={p.uid}
                  draggable
                  onDragStart={(e) => {
                    dragUid.current = p.uid;
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', p.uid);
                  }}
                  onDragOver={(e) => {
                    if (dragUid.current) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    dropOn(p.uid);
                  }}
                >
                  <Thumb source={src} pageIndex={p.pageIndex} rotation={p.rotation} />
                  <p className="card-name" title={`${src.name}, page ${p.pageIndex + 1}`}>
                    <span className="num">{i + 1}</span> {src.name} · p{p.pageIndex + 1}
                  </p>
                  <div className="tools">
                    <button type="button" className="ghost" onClick={() => move(p.uid, -1)} disabled={i === 0} aria-label={`Move page ${i + 1} earlier`}>
                      ←
                    </button>
                    <button type="button" className="ghost" onClick={() => move(p.uid, 1)} disabled={i === pages.length - 1} aria-label={`Move page ${i + 1} later`}>
                      →
                    </button>
                    <button type="button" className="ghost" onClick={() => rotate(p.uid)} aria-label={`Rotate page ${i + 1}`}>
                      ⟳
                    </button>
                    <button type="button" className="ghost danger" onClick={() => removePage(p.uid)} aria-label={`Delete page ${i + 1}`}>
                      ✕
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="row">
            <button type="button" onClick={exportPdf} disabled={busy}>
              {busy ? 'Working…' : `Save PDF (${pages.length} ${pages.length === 1 ? 'page' : 'pages'})`}
            </button>
            <button
              type="button"
              className="ghost"
              aria-expanded={printOpen}
              aria-controls="print-layout-panel"
              onClick={() => setPrintOpen((v) => !v)}
            >
              {printOpen ? 'Hide print layout' : 'Print layout…'}
            </button>
            <button type="button" className="ghost" onClick={clear} disabled={busy}>
              Clear all
            </button>
          </div>

          {printOpen && (
            <div id="print-layout-panel" className="print-panel">
              <h3>Print layout</h3>
              <p className="lead">
                Put several pages on each sheet of paper, in the order above. The preview shows what will print.
                Reorder, rotate or delete pages above and the preview updates.
              </p>
              <PrintLayoutPanel sources={sources} pages={pages} />
            </div>
          )}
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
