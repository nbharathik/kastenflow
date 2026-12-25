// Where the bar over picked words stands: over their first line, else under
// their last, never on the words, not under the pointer, and inside the pane.

import type { Rect } from "../ui/dom";

/** Between the bar and the words. */
const GAP = 8;
/** Between the bar and the pane's edges. */
const MARGIN = 8;
/** Kept free round the pointer. */
const CLEAR = 6;

export type Side = "above" | "below";

export interface Placing {
  /** Where the picked words start and end: the caret's box at each end. */
  start: Rect;
  end: Rect;
  size: { width: number; height: number };
  /** What the bar stays inside: the part of the page that shows. */
  bounds: Rect;
  pointer?: { x: number; y: number } | null;
  /** The side tried first. */
  prefer?: Side;
}

export interface Place {
  left: number;
  top: number;
  side: Side;
}

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(value, high));

/** The bar's place in the window, or null when neither end of the words shows with room beside it. */
export function placeToolbar({ start, end, size, bounds, pointer, prefer = "above" }: Placing): Place | null {
  const lowest = bounds.left + MARGIN;
  const furthest = Math.max(lowest, bounds.right - MARGIN - size.width);
  const oneLine = start.top < end.bottom && end.top < start.bottom && start.left <= end.left;
  const middle = (start.left + end.right) / 2 - size.width / 2;
  const at = (side: Side): Place => ({
    side,
    top: side === "above" ? start.top - GAP - size.height : end.bottom + GAP,
    left: clamp(oneLine ? middle : side === "above" ? start.left : end.right - size.width / 2, lowest, furthest),
  });
  const fits = ({ top }: Place) => top >= bounds.top + MARGIN / 2 && top + size.height <= bounds.bottom - MARGIN / 2;
  const covers = ({ left, top }: Place) =>
    !!pointer && pointer.x > left - CLEAR && pointer.x < left + size.width + CLEAR && pointer.y > top - CLEAR && pointer.y < top + size.height + CLEAR;

  const places = (prefer === "above" ? (["above", "below"] as const) : (["below", "above"] as const)).map(at).filter(fits);
  const free = places.find((place) => !covers(place));
  if (free || !places[0] || !pointer) return free ?? places[0] ?? null;
  // Under the pointer on every side that has room: beside the pointer, on the side with more of it.
  const [place] = places;
  const left = pointer.x - bounds.left > bounds.right - pointer.x ? pointer.x - CLEAR - size.width : pointer.x + CLEAR;
  return { ...place, left: clamp(left, lowest, furthest) };
}
