// Where a dragged block lands beside another: the pointer at the right edge of
// a block, or clearly out of the page at its left. The grip a block is dragged
// by stands left of it, so a plain up or down move must not count as "left",
// and between two columns the gap belongs to the column before it.

import type { EditorView } from "@milkdown/kit/prose/view";

import type { Beside } from "./edit";

/** How near the right edge the pointer means "beside". */
const EDGE = 44;
/** How far left of a block it does: past the handle, which reaches 50 px out. */
const OUT = 56;
/** Half the gap between two columns (columns.css). */
const HALF_GAP = 16;
/** Narrower than this, columns stand one under the other, and nothing is "beside". */
const LEAST_ROOM = 460;

export interface SideDrop {
  beside: Beside;
  /** The upright line, in the window's pixels. */
  x: number;
  top: number;
  bottom: number;
}

/** The place beside a block or column at the pointer, or null when it is not at an edge. */
export function sideAt(view: EditorView, x: number, y: number): SideDrop | null {
  if (view.dom.getBoundingClientRect().width < LEAST_ROOM) return null;
  const { doc } = view.state;
  let found: { pos: number; el: HTMLElement; box: DOMRect; columns: boolean } | null = null;
  doc.forEach((node, pos) => {
    if (found) return;
    const el = view.nodeDOM(pos);
    if (!(el instanceof HTMLElement)) return;
    const box = el.getBoundingClientRect();
    if (box.height > 0 && y >= box.top && y <= box.bottom) found = { pos, el, box, columns: node.type.name === "columns" };
  });
  if (!found) return null;
  const { pos, el, box, columns } = found as { pos: number; el: HTMLElement; box: DOMRect; columns: boolean };
  const spot = (column: number | null, side: "left" | "right", at: number): SideDrop => ({ beside: { pos, column, side }, x: at, top: box.top, bottom: box.bottom });
  if (!columns) {
    // A block can be narrower than the page (a small picture): the page's edge counts, not its own.
    const page = view.dom.getBoundingClientRect();
    const style = getComputedStyle(view.dom);
    const left = page.left + (Number.parseFloat(style.paddingLeft) || 0);
    const right = page.right - (Number.parseFloat(style.paddingRight) || 0);
    if (x > right - EDGE) return spot(null, "right", right + HALF_GAP / 2);
    if (x < left - OUT) return spot(null, "left", left - HALF_GAP / 2);
    return null;
  }
  const boxes = Array.from(el.querySelectorAll<HTMLElement>(":scope > .kasten-columns-body > .kasten-column"), (c) => c.getBoundingClientRect());
  if (boxes.length > 1 && boxes[0]!.top !== boxes[1]!.top) return null;
  if (boxes[0] && x < boxes[0].left - OUT) return spot(0, "left", boxes[0].left - HALF_GAP);
  for (const [i, column] of boxes.entries()) {
    const edge = Math.min(EDGE, column.width / 4);
    const end = i === boxes.length - 1 ? Infinity : column.right + 2;
    if (x > column.right - edge && x <= end) return spot(i, "right", column.right + HALF_GAP);
  }
  return null;
}
