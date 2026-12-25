// Putting a short list in order with the pointer: the row follows it, the
// others make room at once, and Escape puts everything back. The list tells
// its new order as it changes; only the row in the hand is moved here.

import type { PointerEvent } from "react";

import { SLOP, swallowClick } from "../../ui/pointer-drag";

interface Reorder {
  /** The row that is dragged now is this one, or none. */
  held(id: string | null): void;
  /** Its new place, while it is dragged. */
  to(id: string, at: number): void;
  /** Let go, or put back. */
  done(keep: boolean): void;
}

/** Starts on a press on a row (`[data-order]` in `list`), and becomes a drag after a few pixels. */
export function startReorder(event: PointerEvent<HTMLElement>, list: HTMLElement, id: string, reorder: Reorder): void {
  if (event.button !== 0) return;
  const pressed = event.clientY;
  const rows = () => [...list.querySelectorAll<HTMLElement>("[data-order]")];
  const mine = () => rows().find((row) => row.dataset.order === id);
  const first = mine();
  if (!first) return;
  const { height } = first.getBoundingClientRect();
  const grab = pressed - first.offsetTop;
  let held = false;
  let y = pressed;

  const follow = () => {
    const row = mine();
    if (row) row.style.transform = `translateY(${y - grab - row.offsetTop}px)`;
  };
  // The others move, and the row in the hand stays under the pointer: placed again whenever the list is drawn anew.
  const drawn = new MutationObserver(follow);
  const onMove = (move: globalThis.PointerEvent) => {
    y = move.clientY;
    if (!held && Math.abs(y - pressed) < SLOP) return;
    if (!held) {
      held = true;
      reorder.held(id);
      drawn.observe(list, { childList: true });
    }
    const all = rows();
    const at = Math.max(0, Math.min(all.length - 1, Math.round((y - grab - (all[0]?.offsetTop ?? 0)) / height)));
    if (all[at]?.dataset.order !== id) reorder.to(id, at);
    follow();
  };
  const end = (keep: boolean) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    drawn.disconnect();
    const row = mine();
    if (row) row.style.transform = "";
    if (!held) return;
    swallowClick();
    reorder.held(null);
    reorder.done(keep);
  };
  const onUp = () => end(true);
  const onCancel = () => end(false);
  const onKey = (key: KeyboardEvent) => {
    if (key.key !== "Escape" || !held) return;
    key.preventDefault();
    key.stopPropagation();
    end(false);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKey, true);
}
