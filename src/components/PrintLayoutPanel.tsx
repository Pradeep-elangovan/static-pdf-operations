import { useEffect, useMemo, useRef, useState } from 'react';
import type { PdfSource } from '../lib/pdfFiles';
import type { PageRef } from '../lib/pdfOps';
import {
  PER_SHEET_CHOICES,
  SHEET_SIZES,
  buildGroups,
  layoutSheets,
  mm,
  opensLike,
  type Orientation,
  type PageDim,
  type Placement,
  type Sheet,
  type SheetSizeId,
  type Split,
} from '../lib/layout';
import { buildPrintPdf, readPageDims } from '../lib/printPdf';
import { thumbnail } from '../lib/render';
import { savePdf } from '../lib/download';

type PerSheet = 1 | 2 | 3 | 4 | 6 | 8 | 9 | 'custom';
const FIXED_CHOICES: PerSheet[] = [1, 2, 4, 6, 9, 'custom'];

const MARGINS = [
  { id: 'none', label: 'None', pt: 0 },
  { id: 'small', label: 'Small (5 mm)', pt: mm(5) },
  { id: 'medium', label: 'Medium (10 mm)', pt: mm(10) },
] as const;

const GAP_PT = 8;

/** A page preview that follows the turn the person gave it in the page grid above. */
function PageImage({ source, page, placement }: { source: PdfSource; page: PageRef; placement: Placement }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    thumbnail(source.id, source.bytes, page.pageIndex, 420)
      .then((u) => alive && setUrl(u))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [source, page.pageIndex]);

  if (!url) return <span className="hint">{page.pageIndex + 1}</span>;
  if (page.rotation % 180 === 0) {
    return <img src={url} alt="" draggable={false} style={{ transform: page.rotation ? 'rotate(180deg)' : undefined }} />;
  }
  // A quarter turn swaps the picture's width and height, so size it from the box's other side.
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      className="quarter"
      style={{
        width: `${(placement.h / placement.w) * 100}%`,
        height: `${(placement.w / placement.h) * 100}%`,
        transform: `translate(-50%, -50%) rotate(${page.rotation}deg)`,
      }}
    />
  );
}

type PreviewProps = {
  sheet: Sheet;
  arranged: PageRef[];
  sources: Map<string, PdfSource>;
  label: string;
  borders: boolean;
  upsideDown: boolean;
  customCount: number | null;
  onCount: (n: number) => void;
};

function SheetPreview({ sheet, arranged, sources, label, borders, upsideDown, customCount, onCount }: PreviewProps) {
  const first = sheet.placements[0].page + 1; // every sheet holds at least one page
  const last = sheet.placements[sheet.placements.length - 1].page + 1;
  const pageText = first === last ? `page ${first}` : `pages ${first}–${last}`;

  return (
    <li className="sheet-card">
      <div className="sheet-head">
        <span>
          <strong>{label}</strong> <span className="hint">· {pageText}</span>
        </span>
        {customCount !== null && (
          <select aria-label={`Pages on ${label}`} value={customCount} onChange={(e) => onCount(Number(e.target.value))}>
            {PER_SHEET_CHOICES.map((n) => (
              <option key={n} value={n}>
                {n} per sheet
              </option>
            ))}
          </select>
        )}
      </div>
      <div
        className="sheet"
        style={{
          aspectRatio: `${sheet.width} / ${sheet.height}`,
          transform: upsideDown ? 'rotate(180deg)' : undefined,
        }}
      >
        {sheet.placements.map((p) => {
          const ref = arranged[p.page];
          const source = sources.get(ref.fileId);
          if (!source) return null;
          return (
            <div
              key={ref.uid}
              className={borders ? 'placed bordered' : 'placed'}
              style={{
                left: `${(p.x / sheet.width) * 100}%`,
                top: `${(p.y / sheet.height) * 100}%`,
                width: `${(p.w / sheet.width) * 100}%`,
                height: `${(p.h / sheet.height) * 100}%`,
              }}
            >
              <PageImage source={source} page={ref} placement={p} />
            </div>
          );
        })}
      </div>
    </li>
  );
}

type Props = { sources: PdfSource[]; pages: PageRef[] };

/**
 * Lays the arranged pages out on printer sheets: paper size, pages per sheet (even or custom),
 * and two-sided options. Shows a live preview and saves a print-ready PDF.
 */
export function PrintLayoutPanel({ sources, pages }: Props) {
  const [dimsByFile, setDimsByFile] = useState<Map<string, PageDim[]>>(new Map());
  const requested = useRef(new Set<string>());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [size, setSize] = useState<SheetSizeId>('a4');
  const [orientation, setOrientation] = useState<Orientation>('auto');
  const [perSheet, setPerSheet] = useState<PerSheet>(1);
  const [customCounts, setCustomCounts] = useState<number[]>([1]);
  const [marginId, setMarginId] = useState<(typeof MARGINS)[number]['id']>('small');
  const [borders, setBorders] = useState(false);
  const [duplex, setDuplex] = useState(false);
  const [flip, setFlip] = useState<'long' | 'short'>('long');
  const [rotateBacks, setRotateBacks] = useState(false);

  // Read the page sizes of each file once, the first time it is needed.
  useEffect(() => {
    for (const s of sources) {
      if (requested.current.has(s.id)) continue;
      requested.current.add(s.id);
      readPageDims(s.bytes)
        .then((d) => setDimsByFile((prev) => new Map(prev).set(s.id, d)))
        .catch(() => setError(`Could not read the page sizes of ${s.name}.`));
    }
  }, [sources]);

  const sourceById = useMemo(() => new Map(sources.map((s) => [s.id, s])), [sources]);

  // Size of each arranged page as it will look, including turns made in the page grid.
  const dims = useMemo<PageDim[] | null>(() => {
    const out: PageDim[] = [];
    for (const p of pages) {
      const d = dimsByFile.get(p.fileId)?.[p.pageIndex];
      if (!d) return null;
      out.push(p.rotation % 180 === 0 ? d : { w: d.h, h: d.w });
    }
    return out;
  }, [pages, dimsByFile]);

  const margin = MARGINS.find((m) => m.id === marginId)!.pt;
  const split: Split = useMemo(
    () => (perSheet === 'custom' ? { kind: 'custom', counts: customCounts } : { kind: 'fixed', n: perSheet }),
    [perSheet, customCounts],
  );

  const layout = useMemo(() => {
    if (!dims || dims.length === 0) return null;
    const { groups, counts } = buildGroups(dims.length, split);
    const laid = layoutSheets(groups, dims, { size, orientation, margin, gap: GAP_PT });
    return { ...laid, counts };
  }, [dims, split, size, orientation, margin]);

  const choosePerSheet = (value: PerSheet) => {
    // Start the custom list from the layout that was showing, so it can be adjusted sheet by sheet.
    if (value === 'custom') setCustomCounts(layout?.counts.length ? layout.counts : [1]);
    setPerSheet(value);
  };

  const setSheetCount = (index: number, n: number) => {
    if (!layout) return;
    const next = [...layout.counts];
    next[index] = n;
    setCustomCounts(next);
  };

  const save = async () => {
    if (!layout) return;
    setBusy(true);
    setError('');
    try {
      const used = sources.filter((s) => pages.some((p) => p.fileId === s.id));
      const bytes = await buildPrintPdf(used, pages, layout.sheets, { borders, rotateBacks: duplex && rotateBacks });
      const name = used.length === 1 ? `${used[0].name.replace(/\.pdf$/i, '')}-print.pdf` : 'merged-print.pdf';
      savePdf(bytes, name);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the PDF.');
    } finally {
      setBusy(false);
    }
  };

  if (pages.length === 0) return <p className="hint">Add pages above to lay them out for printing.</p>;
  if (!layout) return <p className="hint">Reading page sizes…</p>;

  const { sheets, orientation: resolved, counts } = layout;
  const papers = duplex ? Math.ceil(sheets.length / 2) : sheets.length;
  const opens = opensLike(resolved, flip);
  const sheetLabel = (i: number) =>
    duplex ? `Paper ${Math.floor(i / 2) + 1} ${i % 2 === 0 ? 'front' : 'back'}` : `Sheet ${i + 1}`;

  return (
    <div className="print-layout">
      <form className="print-settings" onSubmit={(e) => e.preventDefault()}>
        <div>
          <label htmlFor="print-size">Paper size</label>
          <select id="print-size" value={size} onChange={(e) => setSize(e.target.value as SheetSizeId)}>
            {Object.entries(SHEET_SIZES).map(([id, s]) => (
              <option key={id} value={id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="print-orient">Paper direction</label>
          <select id="print-orient" value={orientation} onChange={(e) => setOrientation(e.target.value as Orientation)}>
            <option value="auto">Automatic (largest pages)</option>
            <option value="portrait">Portrait</option>
            <option value="landscape">Landscape</option>
          </select>
          {orientation === 'auto' && <p className="hint">Using {resolved} for this layout.</p>}
        </div>

        <fieldset>
          <legend>Pages per sheet</legend>
          <div className="segments">
            {FIXED_CHOICES.map((c) => (
              <label key={c} className={perSheet === c ? 'segment on' : 'segment'}>
                <input type="radio" name="per-sheet" checked={perSheet === c} onChange={() => choosePerSheet(c)} />
                {c === 'custom' ? 'Custom' : c}
              </label>
            ))}
          </div>
          {perSheet === 'custom' && (
            <p className="hint">
              Use the menu above each sheet in the preview to set how many pages it holds. Pages fill the sheets in
              order, and the last choice repeats until the pages run out.
            </p>
          )}
        </fieldset>

        <div>
          <label htmlFor="print-margin">Margin</label>
          <select id="print-margin" value={marginId} onChange={(e) => setMarginId(e.target.value as typeof marginId)}>
            {MARGINS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        <label className="check">
          <input type="checkbox" checked={borders} onChange={(e) => setBorders(e.target.checked)} />
          Draw a thin border around each page
        </label>

        <fieldset>
          <legend>Two-sided printing</legend>
          <label className="check">
            <input type="checkbox" checked={duplex} onChange={(e) => setDuplex(e.target.checked)} />
            I will print on both sides of the paper
          </label>
          {duplex && (
            <>
              <label className="radio">
                <input type="radio" name="flip" checked={flip === 'long'} onChange={() => setFlip('long')} />
                Flip on the long edge
              </label>
              <label className="radio">
                <input type="radio" name="flip" checked={flip === 'short'} onChange={() => setFlip('short')} />
                Flip on the short edge
              </label>
              <p className="note">
                With {resolved} paper, flipping on the {flip} edge makes the pages open like a <strong>{opens}</strong>
                {opens === 'book' ? ' (turn them sideways).' : ' (turn them upward).'} In your print dialog, set
                Two-sided to “Flip on {flip} edge” to match.
              </p>
              <label className="check">
                <input type="checkbox" checked={rotateBacks} onChange={(e) => setRotateBacks(e.target.checked)} />
                Turn back sides upside down
              </label>
              <p className="hint">
                Leave this off first. Turn it on only if a test print comes out with the backs upside down.
              </p>
            </>
          )}
        </fieldset>

        <p className="summary">
          {pages.length} {pages.length === 1 ? 'page' : 'pages'} on {sheets.length}{' '}
          {sheets.length === 1 ? 'sheet' : 'sheets'}
          {duplex && ` (${papers} ${papers === 1 ? 'piece' : 'pieces'} of paper)`}
        </p>

        <button type="button" onClick={save} disabled={busy}>
          {busy ? 'Working…' : 'Save print-ready PDF'}
        </button>
        <p className="hint">When printing, choose “Actual size” or 100%. “Fit to page” would shrink the layout.</p>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>

      <ol className="print-preview" aria-label="Preview of each sheet">
        {sheets.map((sheet, i) => (
          <SheetPreview
            key={sheet.index}
            sheet={sheet}
            arranged={pages}
            sources={sourceById}
            label={sheetLabel(i)}
            borders={borders}
            upsideDown={duplex && rotateBacks && i % 2 === 1}
            customCount={perSheet === 'custom' ? counts[i] : null}
            onCount={(n) => setSheetCount(i, n)}
          />
        ))}
      </ol>
    </div>
  );
}
