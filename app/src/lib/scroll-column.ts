// Bringing something to the top of the column it is in, and scrolling nothing
// else: `scrollIntoView` moves everything around the column too.

/** Scrolls `column` so that `el` stands `room` pixels under its top edge. */
export function scrollToTop(el: Element, column: Element, room = 0): void {
  column.scrollTop += el.getBoundingClientRect().top - column.getBoundingClientRect().top - room;
}

/** Scrolls `row` sideways, and only it, until `el` is in sight. */
export function scrollAcross(el: Element, row: Element): void {
  const [at, seen] = [el.getBoundingClientRect(), row.getBoundingClientRect()];
  if (at.left < seen.left) row.scrollLeft -= seen.left - at.left;
  else if (at.right > seen.right) row.scrollLeft += Math.min(at.right - seen.right, at.left - seen.left);
}

/** How long after a group is drawn its last parts may still be loading. */
const GROWS_MS = 1500;

/** Scrolls `column` to where it was left. While what it holds is still coming in it may be too short for that, so it goes on
 * as it grows, unless it was scrolled since. Returns how to stop. */
export function scrollBack(column: Element, top: number): (() => void) | undefined {
  column.scrollTop = top;
  let reached = column.scrollTop;
  if (reached >= top - 1 || typeof ResizeObserver === "undefined") return undefined;
  const watch = new ResizeObserver(() => {
    if (Math.abs(column.scrollTop - reached) > 1) return stop();
    column.scrollTop = top;
    reached = column.scrollTop;
    if (reached >= top - 1) stop();
  });
  const timer = setTimeout(stop, GROWS_MS);
  function stop() {
    clearTimeout(timer);
    watch.disconnect();
  }
  // The column keeps its size; what is in it grows.
  for (const child of column.children) for (const el of [child, ...child.children]) watch.observe(el);
  return stop;
}
