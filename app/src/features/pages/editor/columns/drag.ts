// Dragging the gutter between two columns to set their widths. The widths
// follow the pointer on the page at once; letting go writes the ratio in one
// step (one Undo), and Escape puts the old widths back.

import { MIN_SHARE } from "./serialize";

/** The columns' gap in pixels, as columns.css sets it. */
export const GAP = 32;
/** What a column should have for its words, in pixels: with less the columns stand one under the other. */
const FOR_WORDS = 150;
/** From how many pixels on columns stand side by side, as columns.css has it. The last is less than a page of the usual width has, so that there every width a person gives them holds. */
const ROOMS = [460, 560, 640] as const;

const sum = (parts: readonly number[]) => parts.reduce((a, b) => a + b, 0);

/** The widths as whole percentages adding up to 100. */
export function asPercent(parts: readonly number[]): number[] {
  const total = sum(parts);
  const pct = parts.map((p) => Math.round((p / total) * 100));
  pct[pct.length - 1] = 100 - sum(pct.slice(0, -1));
  return pct;
}

/** The room these columns need to stand side by side: more, the narrower the narrowest of them is. */
export function roomFor(parts: readonly number[]): number {
  const share = Math.min(...parts) / sum(parts);
  return ROOMS.find((room) => (room - GAP * (parts.length - 1)) * share >= FOR_WORDS) ?? ROOMS.at(-1)!;
}

/** The least share in percent that one of `count` columns can be given in `width` pixels: one that leaves them side by side there. */
export function leastShare(width: number, count: number): number {
  const room = ROOMS.filter((from) => from <= width).at(-1);
  if (room === undefined || room === ROOMS.at(-1)) return MIN_SHARE;
  return Math.min(Math.ceil((FOR_WORDS / (room - GAP * (count - 1))) * 100), Math.floor(100 / count));
}

/**
 * The widths after the gutter after column `cut` (0 is the first) moves by
 * `delta` percent of the whole: the column before grows and the one after
 * shrinks by as much, and neither goes under `least`. Whole percentages.
 */
export function ratioAfterDrag(parts: readonly number[], cut: number, delta: number, least = MIN_SHARE): number[] {
  const total = sum(parts);
  const pct = parts.map((p) => (p / total) * 100);
  const before = pct[cut];
  const after = pct[cut + 1];
  if (before === undefined || after === undefined) return asPercent(parts);
  // One that is narrower already can only grow.
  const moved = Math.min(Math.max(delta, Math.min(least - before, 0)), Math.max(after - least, 0));
  const next = [...pct];
  next[cut] = Math.round(before + moved);
  next[cut + 1] = after - moved;
  // Every other column rounds on its own; the one after the gutter takes what is left of 100.
  const others = next.map((p, i) => (i === cut + 1 ? 0 : Math.round(p)));
  next[cut + 1] = 100 - sum(others);
  return next.map((p, i) => (i === cut + 1 ? p : others[i]!));
}

export interface GutterDrag {
  /** The columns' widths when the drag began. */
  start: readonly number[];
  /** Which gutter: after column `cut`. */
  cut: number;
  /** The width the percentages are shares of, in pixels (the columns' room without their gaps). */
  room: number;
  /** No column gets less than this, in percent. */
  least: number;
  /** The widths as the pointer has them now (live, not yet written). */
  onMove(parts: number[]): void;
  /** Let go: write these widths. */
  onDrop(parts: number[]): void;
  /** Escape or a lost pointer: put the old widths back. */
  onCancel(): void;
}

/** Follows a pointer pressed on a gutter. Returns what ends the drag early, quietly. */
export function dragGutter(event: PointerEvent, gutter: HTMLElement, drag: GutterDrag): () => void {
  const pointer = event.pointerId;
  const x0 = event.clientX;
  let latest = [...drag.start];
  let done = false;

  const partsAt = (x: number) => ratioAfterDrag(drag.start, drag.cut, ((x - x0) / Math.max(drag.room, 1)) * 100, drag.least);
  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    latest = partsAt(e.clientX);
    drag.onMove(latest);
  };
  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    latest = partsAt(e.clientX);
    finish(true);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopPropagation();
    finish(false);
  };

  function finish(drop: boolean, quiet = false): void {
    if (done) return;
    done = true;
    gutter.removeEventListener("pointermove", onMove);
    gutter.removeEventListener("pointerup", onUp);
    gutter.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    if (gutter.hasPointerCapture?.(pointer)) gutter.releasePointerCapture(pointer);
    if (quiet) return;
    if (drop) drag.onDrop(latest);
    else drag.onCancel();
  }
  const onCancel = () => finish(false);

  gutter.setPointerCapture?.(pointer);
  gutter.addEventListener("pointermove", onMove);
  gutter.addEventListener("pointerup", onUp);
  gutter.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKey, true);
  return () => finish(false, true);
}
