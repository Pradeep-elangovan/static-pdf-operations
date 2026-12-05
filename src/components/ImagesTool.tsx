import { useEffect, useRef, useState } from 'react';
import { imagesToPdf, type ImageItem, type PageSize } from '../lib/images';
import { newId } from '../lib/pdfFiles';
import { savePdf } from '../lib/download';
import { FilePicker } from './FilePicker';
import { Sortable } from './Sortable';

export function ImagesTool() {
  const [items, setItems] = useState<ImageItem[]>([]);
  const [pageSize, setPageSize] = useState<PageSize>('a4');
  const [margin, setMargin] = useState(18);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const latest = useRef(items);
  latest.current = items;
  useEffect(() => () => latest.current.forEach((i) => URL.revokeObjectURL(i.url)), []);

  const add = (files: File[]) => {
    setError('');
    setItems((prev) => [
      ...prev,
      ...files.map((file) => ({ id: newId(), file, url: URL.createObjectURL(file), rotation: 0 })),
    ]);
  };

  const remove = (id: string) => {
    setItems((prev) => {
      prev.filter((i) => i.id === id).forEach((i) => URL.revokeObjectURL(i.url));
      return prev.filter((i) => i.id !== id);
    });
  };

  const move = (index: number, delta: number) => {
    setItems((prev) => {
      const to = index + delta;
      if (to < 0 || to >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[to]] = [next[to], next[index]];
      return next;
    });
  };

  /** Moves the image at `from` to position `to`, used by dragging. */
  const reorder = (from: number, to: number) =>
    setItems((prev) => {
      if (from === to || from < 0 || to < 0 || from >= prev.length || to >= prev.length) return prev;
      const next = [...prev];
      const [picked] = next.splice(from, 1);
      next.splice(to, 0, picked);
      return next;
    });

  const rotate = (id: string) =>
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, rotation: (i.rotation + 90) % 360 } : i)));

  const clear = () => {
    items.forEach((i) => URL.revokeObjectURL(i.url));
    setItems([]);
    setError('');
  };

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      savePdf(await imagesToPdf(items, { pageSize, margin }), 'images.pdf');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the PDF.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="images-title">
      <h2 id="images-title">Images to PDF</h2>
      <p className="lead">Put one or more images into a single PDF. Each image becomes a page, in the order shown.</p>

      <FilePicker kind="image" multiple label="Drop JPG, PNG or WebP images here" onFiles={add} />

      {items.length > 0 && (
        <>
          {items.length > 1 && <p className="hint reorder-hint">Hold the grip bar on a picture and drag it to reorder.</p>}
          <Sortable
            items={items}
            getId={(item) => item.id}
            onMove={reorder}
            label="Images in page order"
            renderGhost={(item) => (
              <div className="thumb">
                <img src={item.url} alt="" draggable={false} style={{ transform: `rotate(${item.rotation}deg)` }} />
              </div>
            )}
            renderItem={(item, i, handleProps) => (
              <>
                <div className="drag-handle" {...handleProps} aria-hidden="true">
                  <span className="grip">⠿</span>
                  <span className="num">{i + 1}</span>
                </div>
                <div className="thumb">
                  <img
                    src={item.url}
                    alt={item.file.name}
                    draggable={false}
                    style={{ transform: `rotate(${item.rotation}deg)` }}
                  />
                </div>
                <p className="card-name" title={item.file.name}>
                  {item.file.name}
                </p>
                <div className="tools">
                  <button type="button" className="ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move ${item.file.name} earlier`}>
                    ←
                  </button>
                  <button type="button" className="ghost" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={`Move ${item.file.name} later`}>
                    →
                  </button>
                  <button type="button" className="ghost" onClick={() => rotate(item.id)} aria-label={`Rotate ${item.file.name}`}>
                    ⟳
                  </button>
                  <button type="button" className="ghost danger" onClick={() => remove(item.id)} aria-label={`Remove ${item.file.name}`}>
                    ✕
                  </button>
                </div>
              </>
            )}
          />

          <div className="options">
            <div>
              <label htmlFor="img-size">Page size</label>
              <select id="img-size" value={pageSize} onChange={(e) => setPageSize(e.target.value as PageSize)}>
                <option value="a4">A4</option>
                <option value="letter">US Letter</option>
                <option value="fit">Same as image</option>
              </select>
            </div>
            <div>
              <label htmlFor="img-margin">Margin</label>
              <select id="img-margin" value={margin} onChange={(e) => setMargin(Number(e.target.value))}>
                <option value={0}>None</option>
                <option value={18}>Small</option>
                <option value={36}>Medium</option>
              </select>
            </div>
          </div>

          <div className="row">
            <button type="button" onClick={create} disabled={busy}>
              {busy ? 'Creating…' : `Create PDF (${items.length} ${items.length === 1 ? 'page' : 'pages'})`}
            </button>
            <button type="button" className="ghost" onClick={clear} disabled={busy}>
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
