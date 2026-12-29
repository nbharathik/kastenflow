// What fits in a bar: plain sums over widths that were measured once, so a
// window that is dragged narrower measures nothing.

/** How many of the parts fit in `room`, first to last, with `gap` between them. */
export function fitCount(widths: readonly number[], room: number, gap = 0): number {
  let used = 0;
  for (let i = 0; i < widths.length; i++) {
    used += widths[i]! + (i > 0 ? gap : 0);
    if (used > room) return i;
  }
  return widths.length;
}

/** Which parts of a path to leave out so the rest fits in `room`: from the
 * middle, nearest the first, one after the other. The last stays always, and
 * the first as long as anything else does. A last part of no width is not in
 * sight: the first then stays in any case, cut short, as there would be
 * nothing left to read. `more` is the width of the "…" in their place.
 * Returns the run left out, `[from, to)`. */
export function fitPath(widths: readonly number[], room: number, more: number): readonly [number, number] {
  const total = widths.reduce((sum, w) => sum + w, 0);
  if (total <= room || widths.length < 2) return [0, 0];
  let left = total + more;
  for (let to = 2; to < widths.length; to++) {
    left -= widths[to - 1]!;
    if (left <= room) return [1, to];
  }
  const last = widths.length - 1;
  if (widths[last] === 0) return last > 1 ? [1, last] : [0, 0];
  return [0, last];
}
