// Pure layout maths for the print module. No browser or PDF library code in here,
// so the same result drives both the on-screen preview and the saved PDF.

export type SheetSizeId = 'a5' | 'a4' | 'a3' | 'letter' | 'legal';

/** Portrait sizes in PDF points (1 pt = 1/72 inch). */
export const SHEET_SIZES: Record<SheetSizeId, { label: string; w: number; h: number }> = {
  a5: { label: 'A5', w: 419.53, h: 595.28 },
  a4: { label: 'A4', w: 595.28, h: 841.89 },
  a3: { label: 'A3', w: 841.89, h: 1190.55 },
  letter: { label: 'US Letter', w: 612, h: 792 },
  legal: { label: 'US Legal', w: 612, h: 1008 },
};

/** Choices offered for "pages per sheet". */
export const PER_SHEET_CHOICES = [1, 2, 3, 4, 6, 8, 9] as const;

export type Orientation = 'auto' | 'portrait' | 'landscape';

/** Size of a source page as it is displayed (rotation already applied), in points. */
export type PageDim = { w: number; h: number };

/** Where a source page lands on a sheet. Origin is the sheet's top-left corner, in points. */
export type Placement = { page: number; x: number; y: number; w: number; h: number };

export type Sheet = { index: number; width: number; height: number; placements: Placement[] };

export type Split = { kind: 'fixed'; n: number } | { kind: 'custom'; counts: number[] };

export type LayoutOptions = {
  size: SheetSizeId;
  orientation: Orientation;
  /** Blank border around the sheet, in points. */
  margin: number;
  /** Space between pages on the same sheet, in points. */
  gap: number;
};

const MM = 72 / 25.4;
export const mm = (value: number) => value * MM;

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

/**
 * Splits the pages into sheets, in order.
 * - fixed: every sheet takes `n` pages.
 * - custom: sheet i takes counts[i]; when the list runs out, the last count repeats.
 * `counts` is what was asked for on each sheet that exists. A final sheet may hold fewer pages.
 */
export function buildGroups(total: number, split: Split): { groups: number[][]; counts: number[] } {
  const groups: number[][] = [];
  const counts: number[] = [];
  let next = 0;
  while (next < total) {
    const i = groups.length;
    const asked =
      split.kind === 'fixed' ? split.n : (split.counts[i] ?? split.counts[split.counts.length - 1] ?? 1);
    const n = Math.max(1, Math.floor(asked));
    counts.push(n);
    const end = Math.min(next + n, total);
    groups.push(range(next, end));
    next = end;
  }
  return { groups, counts };
}

/** Picks the columns x rows grid that makes pages of the given aspect ratio (w/h) as large as possible. */
export function bestGrid(n: number, areaW: number, areaH: number, gap: number, aspect: number) {
  let best = { cols: 1, rows: n, area: -1, empty: 0 };
  for (let cols = 1; cols <= n; cols++) {
    const rows = Math.ceil(n / cols);
    const cw = (areaW - gap * (cols - 1)) / cols;
    const ch = (areaH - gap * (rows - 1)) / rows;
    if (cw <= 0 || ch <= 0) continue;
    const h = Math.min(ch, cw / aspect);
    const area = h * h * aspect;
    const empty = cols * rows - n;
    const better = area > best.area + 1e-6 || (Math.abs(area - best.area) <= 1e-6 && empty < best.empty);
    if (better) best = { cols, rows, area, empty };
  }
  return best;
}

function layoutAt(groups: number[][], dims: PageDim[], landscape: boolean, opts: LayoutOptions): Sheet[] {
  const base = SHEET_SIZES[opts.size];
  const width = landscape ? base.h : base.w;
  const height = landscape ? base.w : base.h;
  const areaW = Math.max(1, width - 2 * opts.margin);
  const areaH = Math.max(1, height - 2 * opts.margin);

  return groups.map((group, index) => {
    const n = group.length;
    const aspect = group.reduce((sum, p) => sum + dims[p].w / dims[p].h, 0) / n;
    const { cols, rows } = bestGrid(n, areaW, areaH, opts.gap, aspect);
    const cw = (areaW - opts.gap * (cols - 1)) / cols;
    const ch = (areaH - opts.gap * (rows - 1)) / rows;

    const placements = group.map((page, slot) => {
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const cellX = opts.margin + col * (cw + opts.gap);
      const cellY = opts.margin + row * (ch + opts.gap);
      const scale = Math.min(cw / dims[page].w, ch / dims[page].h);
      const w = dims[page].w * scale;
      const h = dims[page].h * scale;
      return { page, x: cellX + (cw - w) / 2, y: cellY + (ch - h) / 2, w, h };
    });
    return { index, width, height, placements };
  });
}

const drawnArea = (sheets: Sheet[]) =>
  sheets.reduce((sum, s) => sum + s.placements.reduce((a, p) => a + p.w * p.h, 0), 0);

/**
 * Lays the sheets out. With orientation "auto" it tries both and keeps the one
 * that prints the pages larger overall.
 */
export function layoutSheets(groups: number[][], dims: PageDim[], opts: LayoutOptions) {
  if (opts.orientation !== 'auto') {
    const landscape = opts.orientation === 'landscape';
    return {
      sheets: layoutAt(groups, dims, landscape, opts),
      orientation: (landscape ? 'landscape' : 'portrait') as 'portrait' | 'landscape',
    };
  }
  const portrait = layoutAt(groups, dims, false, opts);
  const landscape = layoutAt(groups, dims, true, opts);
  return drawnArea(landscape) > drawnArea(portrait) * 1.0001
    ? { sheets: landscape, orientation: 'landscape' as const }
    : { sheets: portrait, orientation: 'portrait' as const };
}

/**
 * For two-sided printing: how the pages will open, given the sheet orientation and
 * which edge the paper is flipped on.
 */
export function opensLike(orientation: 'portrait' | 'landscape', flip: 'long' | 'short'): 'book' | 'notepad' {
  const bookEdge = orientation === 'portrait' ? 'long' : 'short';
  return flip === bookEdge ? 'book' : 'notepad';
}
