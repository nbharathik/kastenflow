// How tall each smart block was when it was last seen, so that the place it
// takes is kept while it loads and the text under it does not jump. Kept in
// memory and in this browser's storage: a convenience, never in the vault.

const KEY = "kasten.smart.heights";
/** The most blocks remembered; the ones not seen for longest go first. */
export const MOST_HEIGHTS = 200;

let known: Map<string, number> | null = null;

function heights(): Map<string, number> {
  if (known) return known;
  known = new Map();
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (Array.isArray(kept)) for (const [key, px] of kept as [unknown, unknown][]) if (typeof key === "string" && typeof px === "number" && px > 0) known.set(key, px);
  } catch {
    // Nothing kept, or nothing that can be read: each block says its height again.
  }
  return known;
}

/** The name a block's height is kept under: a named view has a height of its own. */
export const heightKey = (pageId: string, view: string): string => (view ? `${pageId}#${view}` : pageId);

export const heightOf = (key: string): number | undefined => heights().get(key);

export function keepHeight(key: string, px: number): void {
  const all = heights();
  if (all.get(key) === px) return;
  all.delete(key);
  all.set(key, px);
  for (const oldest of all.keys()) {
    if (all.size <= MOST_HEIGHTS) break;
    all.delete(oldest);
  }
  try {
    localStorage.setItem(KEY, JSON.stringify([...all]));
  } catch {
    // Storage is full or off: it is remembered for as long as the window is open.
  }
}

/** Forgets every height (tests). */
export function forgetHeights(): void {
  known = null;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing was kept.
  }
}
