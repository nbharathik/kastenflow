// What stays picked in the Library, and how many cards stand side by side.
// Pure, so the rules are easy to test.

/** The selection with `path` added, or removed when it was in. */
export function toggle(selected: ReadonlySet<string>, path: string): Set<string> {
  const next = new Set(selected);
  if (!next.delete(path)) next.add(path);
  return next;
}

/** The selection once the cards on show that are picked are `picked`. A pick
 * that a search or a filter hides is kept for when the card comes back, but
 * letting go of everything on show lets go of those too: nobody sees them. */
export function afterPicking(selected: ReadonlySet<string>, shown: ReadonlySet<string>, picked: readonly string[]): Set<string> {
  if (picked.length === 0 && [...selected].some((path) => shown.has(path))) return new Set();
  return new Set([...[...selected].filter((path) => !shown.has(path)), ...picked]);
}

/** A card is at least this wide; the same numbers are in library.css. */
const LEAST = 224;
const GAP = 16;

/** The cards side by side in `width` pixels. */
export const columnsIn = (width: number): number => Math.max(1, Math.floor((width + GAP) / (LEAST + GAP)));
