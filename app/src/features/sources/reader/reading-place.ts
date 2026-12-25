// Where each PDF was left, kept in this browser so a PDF opens again where
// the reader stopped, and where it stands in its pane. A place is a page and
// how far down it, never pixels: a page is as tall as its pane is wide, so
// pixels would mean another line after every change of width. It is kept as one
// number (2.25 is a quarter down page 2; a whole number, as earlier versions
// kept it, is the page's top). The newest 200 are kept.

const KEY = "kasten.readerPages";
const MOST = 200;

function all(): Record<string, number> {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "{}") as unknown;
    return kept && typeof kept === "object" ? (kept as Record<string, number>) : {};
  } catch {
    return {};
  }
}

/** Where the PDF at `path` was left, if anywhere. */
export function lastPlace(path: string): number | null {
  const place = all()[path];
  return typeof place === "number" && place >= 1 ? place : null;
}

/** Remembers where the PDF at `path` stands. */
export function keepPlace(path: string, place: number): void {
  const rest = Object.entries(all()).filter(([p]) => p !== path);
  const kept = Object.fromEntries([...rest.slice(-(MOST - 1)), [path, Math.round(place * 10_000) / 10_000]]);
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Storage full or blocked: the PDF opens at the top next time.
  }
}

/** A page as laid out: its top in the scrolled sheet, and its height. */
export interface Laid {
  top: number;
  height: number;
}

/** Just under the end of a page, so that a place in the gap after it stays on it. */
const END = 0.9999;

/** The place `y` pixels down the scrolled sheet is at. */
export function placeAt(pages: readonly Laid[], y: number): number {
  let n = 0;
  while (n + 1 < pages.length && pages[n + 1]!.top <= y) n++;
  const page = pages[n];
  if (!page || page.height <= 0) return n + 1;
  return n + 1 + Math.min(Math.max((y - page.top) / page.height, 0), END);
}

/** How far down the scrolled sheet a place is, in pixels; null when it has no such page. */
export function pixelsOf(pages: readonly Laid[], place: number): number | null {
  const n = Math.floor(place);
  const page = pages[n - 1];
  return page ? page.top + (place - n) * page.height : null;
}
