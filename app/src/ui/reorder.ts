// Putting a short list in order with the pointer: the row follows it, the
// others make room at once, and Escape puts everything back. Let go, it glides
// the last bit to its place. The list tells its new order as it changes; only
// the row in the hand is moved here.

import { useRef, useState, type PointerEvent, type RefObject } from "react";
import { flushSync } from "react-dom";

import { motionKind, slide, stopSlide } from "../lib/flip";
import { nudge, scrollerOf, SLOP, swallowClick } from "./pointer-drag";

interface Reorder {
  /** The row that is dragged now is this one, or none. */
  held(id: string | null): void;
  /** Its new place, while it is dragged. */
  to(id: string, at: number): void;
  /** Let go, or put back. */
  done(keep: boolean): void;
}

/** Where a row stands, whatever slide it is in. */
function placeOf(row: HTMLElement): number {
  stopSlide(row);
  return row.getBoundingClientRect().top;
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
  const scroller = scrollerOf(list);
  const scrolled = scroller?.scrollTop ?? 0;
  let held = false;
  let y = pressed;
  let frame = 0;

  /** Where the row in the hand is, in the list. */
  const at = () => y - grab + (scroller ? scroller.scrollTop - scrolled : 0);
  const follow = () => {
    const row = mine();
    if (row) row.style.transform = `translateY(${at() - row.offsetTop}px)`;
  };
  const look = () => {
    const all = rows();
    const place = Math.max(0, Math.min(all.length - 1, Math.round((at() - (all[0]?.offsetTop ?? 0)) / height)));
    if (all[place]?.dataset.order !== id) reorder.to(id, place);
    follow();
  };
  // A list longer than what shows it scrolls while the pointer is near its edge.
  const scroll = () => {
    if (scroller && nudge(scroller, "y", y)) look();
    frame = requestAnimationFrame(scroll);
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
      if (scroller) frame = requestAnimationFrame(scroll);
    }
    look();
  };
  const end = (keep: boolean) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    drawn.disconnect();
    cancelAnimationFrame(frame);
    if (!held) return;
    swallowClick();
    const seen = mine()?.getBoundingClientRect().top;
    // Drawn at once, so that its place can be read and it is never seen there first.
    flushSync(() => {
      reorder.held(null);
      reorder.done(keep);
    });
    const row = mine();
    if (!row) return;
    row.style.transform = "";
    // Ends the way in the list has given it, which would fade it.
    if (motionKind() === "slide" && seen !== undefined) slide(row, [{ translate: `0 ${seen - placeOf(row)}px` }, { translate: "0 0" }], "slide");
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

/** `list` with `id` put where `to` stands. */
export function putAt(list: readonly string[], id: string, to: string): string[] {
  const next = list.filter((one) => one !== id);
  next.splice(list.indexOf(to), 0, id);
  return next;
}

/** Order for a list whose rows carry `data-order`. While a row is in the hand only the list shows the new order;
 * `onMove` hears once, as it is let go, that `id` goes where `to` stood. */
export function useReorder(list: RefObject<HTMLElement | null>, ids: readonly string[], onMove: (id: string, to: string) => void) {
  const [draft, setDraft] = useState<readonly string[] | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const order = draft ?? ids;
  // Read while a drag goes on, after the list was drawn again.
  const latest = useRef({ ids, order, onMove });
  latest.current = { ids, order, onMove };
  const press = (event: PointerEvent<HTMLElement>, id: string) => {
    if (!list.current) return;
    startReorder(event, list.current, id, {
      held: setHeld,
      to: (_, place) => {
        const there = list.current?.querySelectorAll<HTMLElement>("[data-order]")[place]?.dataset.order;
        if (there) setDraft(putAt(latest.current.order, id, there));
      },
      done: (keep) => {
        setDraft(null);
        const { ids, order, onMove } = latest.current;
        const there = ids[order.indexOf(id)];
        if (keep && there !== undefined && there !== id) onMove(id, there);
      },
    });
  };
  return { order, held, press };
}
