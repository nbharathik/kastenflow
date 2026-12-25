// Where a PDF's pages are in the reader's scroll: one under another, in the
// middle, each at its own size. Worked out from the sizes alone, so a PDF of
// thousands of pages draws only those near the view. Pure.

export interface PageSize {
  width: number;
  height: number;
}

/** Between two pages, in pixels at every zoom. */
export const GAP = 18;

export interface PageLayout {
  /** Each page's top in the sheet, by page number less one. */
  tops: Float64Array;
  /** The zoom. */
  scale: number;
  /** Each page's own scale, by page number less one: less than the zoom for one that would not fit the pane it is fitted to. */
  scales: Float64Array;
  sizes: readonly PageSize[];
  height: number;
  /** The widest page. */
  width: number;
}

/** `most` is the room that every page is to fit into, in pixels: one on its side among upright ones is drawn smaller than they are. */
export function layoutOf(count: number, sizes: ReadonlyMap<number, PageSize>, usual: PageSize, scale: number, most: PageSize = { width: Infinity, height: Infinity }): PageLayout {
  const tops = new Float64Array(count);
  const scales = new Float64Array(count);
  const all: PageSize[] = new Array<PageSize>(count);
  let top = 0;
  let width = 0;
  for (let i = 0; i < count; i++) {
    const size = sizes.get(i + 1) ?? usual;
    all[i] = size;
    tops[i] = top;
    const own = (scales[i] = Math.min(scale, most.width / size.width, most.height / size.height));
    top += size.height * own + GAP;
    if (size.width * own > width) width = size.width * own;
  }
  return { tops, scale, scales, sizes: all, height: Math.max(0, top - GAP), width };
}

/** The page at `y` in the sheet, from 1: the last one that starts at or above it. */
export function pageAt(layout: PageLayout, y: number): number {
  let low = 0;
  let high = layout.tops.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (layout.tops[middle]! <= y) low = middle;
    else high = middle - 1;
  }
  return low + 1;
}

/** A point of the sheet that stays where it is in the view when the zoom or the sizes change. */
export interface Anchor {
  page: number;
  /** From the page's top, in points; below 0 or past its height in the gap round it. */
  y: number;
  /** How far below the view's top it is, in pixels. */
  under: number;
}

export function anchorAt(layout: PageLayout, top: number, under = 0): Anchor {
  const page = pageAt(layout, top + under);
  return { page, y: (top + under - layout.tops[page - 1]!) / layout.scales[page - 1]!, under };
}

/** The scroll that has `anchor` back in its place. */
export function topOf(layout: PageLayout, anchor: Anchor): number {
  const at = Math.min(anchor.page, layout.tops.length) - 1;
  return layout.tops[at]! + anchor.y * layout.scales[at]! - anchor.under;
}
