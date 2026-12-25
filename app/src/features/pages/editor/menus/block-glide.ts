// Blocks that find a new place slide there. The blocks around are measured
// before and after the change and moved back by a transform, which then goes:
// the page's own elements are not changed, so the editor sees nothing of it.
// Only what is in or near the window is measured.

import type { EditorView } from "@milkdown/kit/prose/view";

import { FLIP_MAX_ROWS, motionKind, NEAR, slide, stopSlide } from "../../../../lib/flip";

/** The children of `parent` in or near the window, with where each is seen. Hidden ones (a folded section's) are left out. */
function near(parent: Element, into: Map<HTMLElement, number>): void {
  const all = parent.children;
  let low = 0;
  let high = all.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (all[middle]!.getBoundingClientRect().bottom < -NEAR) low = middle + 1;
    else high = middle;
  }
  for (let i = low; i < all.length && into.size <= FLIP_MAX_ROWS; i++) {
    const at = all[i]!.getBoundingClientRect();
    if (at.top > window.innerHeight + NEAR) return;
    if (at.height > 0 && all[i] instanceof HTMLElement) into.set(all[i] as HTMLElement, at.top);
  }
}

/** The list, toggle or column a block stands in, when that is not the page itself. */
const around = (view: EditorView, pos: number): Element | null => {
  const dom = view.nodeDOM(pos);
  const parent = dom instanceof HTMLElement ? dom.parentElement : null;
  return parent && parent !== view.dom && view.dom.contains(parent) ? parent : null;
};

/** Does `change`, which moves the block at `from` to `to` (a place between blocks before the change), and lets the blocks
 * around slide to where they are then. `moved` tells where the block is after it, to slide along: null when a copy of it does. */
export function glideBlocks(view: EditorView, from: number, to: number, change: () => void, moved: (() => number) | null): void {
  if (motionKind() !== "slide" || typeof view.dom.animate !== "function") return change();
  const before = new Map<HTMLElement, number>();
  near(view.dom, before);
  const $to = view.state.doc.resolve(to);
  const beside = $to.nodeAfter ? to : $to.nodeBefore ? to - $to.nodeBefore.nodeSize : null;
  for (const inner of new Set([around(view, from), beside === null ? null : around(view, beside)])) if (inner) near(inner, before);
  const was = view.nodeDOM(from);
  const seen = moved && was instanceof HTMLElement ? was.getBoundingClientRect().top : null;
  change();
  if (before.size > FLIP_MAX_ROWS) return;
  if (seen !== null) {
    const now = view.nodeDOM(moved!());
    if (now instanceof HTMLElement) before.set(now, seen);
  }
  const rows = [...before.keys()].filter((el) => el.isConnected);
  for (const el of rows) stopSlide(el);
  const by = new Map(rows.map((el) => [el, before.get(el)! - el.getBoundingClientRect().top] as const));
  for (const [el, distance] of by) {
    // What it stands in slides too, and takes it along.
    let own = distance;
    for (let up = el.parentElement; up && up !== view.dom; up = up.parentElement) {
      const along = by.get(up);
      if (along === undefined) continue;
      own -= along;
      break;
    }
    if (Math.abs(own) >= 2) slide(el, [{ translate: `0 ${own}px` }, { translate: "0 0" }], "slide");
  }
}
