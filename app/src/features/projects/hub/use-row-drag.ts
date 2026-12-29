// Dragging a project in the list: along its group to give it another place, or
// into another group to give it that group's status. A line shows where it
// would land. The rows are not drawn again while it moves: the marks are
// attributes on the elements, taken off at the end.

import { useEffect, useRef, type PointerEvent, type RefObject } from "react";

import { droppedAt } from "../../../lib/drop";
import { nudge, scrollerOf, SLOP, swallowClick } from "../../../ui/pointer-drag";

export type Drop = { kind: "beside"; folder: string; after: boolean } | { kind: "into"; group: string };

interface Options {
  box: RefObject<HTMLElement | null>;
  /** What a drop of `folder` on the row or header `over` does, if anything. */
  allow(folder: string, over: string, after: boolean): Drop | null;
  drop(folder: string, drop: Drop): void;
}

/** What a press belongs to, rather than to the row. */
const OWN = "button, a, input, [data-pick]";

export function useRowDrag({ box, allow, drop }: Options) {
  const latest = useRef({ allow, drop });
  useEffect(() => {
    latest.current = { allow, drop };
  });
  const stop = useRef<(() => void) | null>(null);
  // The view may go away in the middle of a drag.
  useEffect(() => () => stop.current?.(), []);

  return (event: PointerEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>(".ui-row[data-row]");
    // A finger scrolls the list.
    if (event.button !== 0 || event.pointerType === "touch" || !row || target.closest(OWN)) return;
    const folder = row.dataset.row!;
    const from = { x: event.clientX, y: event.clientY };
    /** How far down the row the pointer holds it. */
    const grab = event.clientY - row.getBoundingClientRect().top;
    let dragging = false;
    let landing: Drop | null = null;
    let marked: HTMLElement | null = null;
    let frame = 0;
    let at = from;

    const mark = (el: HTMLElement | null, how: string) => {
      if (marked !== el) marked?.removeAttribute("data-drop");
      marked = el;
      el?.setAttribute("data-drop", how);
    };
    const look = () => {
      const over = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>("[data-row]");
      if (!over || !box.current?.contains(over)) {
        landing = null;
        return mark(null, "");
      }
      const rect = over.getBoundingClientRect();
      const after = at.y > rect.top + rect.height / 2;
      landing = latest.current.allow(folder, over.dataset.row!, after);
      if (landing?.kind === "into") {
        const { group } = landing;
        mark([...box.current.querySelectorAll<HTMLElement>(".ui-group-head")].find((head) => head.dataset.row === group) ?? null, "into");
      } else mark(landing ? over : null, after ? "after" : "before");
    };
    const scroll = () => {
      const scroller = box.current && scrollerOf(box.current);
      if (scroller && nudge(scroller, "y", at.y)) look();
      frame = requestAnimationFrame(scroll);
    };
    const end = () => {
      stop.current = null;
      cancelAnimationFrame(frame);
      went.abort();
      mark(null, "");
      row.removeAttribute("data-dragged");
      box.current?.removeAttribute("data-dragging");
    };
    const went = new AbortController();
    const { signal } = went;
    stop.current?.();
    stop.current = end;
    window.addEventListener(
      "pointermove",
      (move) => {
        at = { x: move.clientX, y: move.clientY };
        if (!dragging) {
          if (Math.hypot(at.x - from.x, at.y - from.y) < SLOP) return;
          dragging = true;
          row.setAttribute("data-dragged", "");
          box.current?.setAttribute("data-dragging", "");
          frame = requestAnimationFrame(scroll);
        }
        look();
      },
      { signal },
    );
    window.addEventListener(
      "pointerup",
      () => {
        const to = landing;
        const was = dragging;
        end();
        if (!was) return;
        swallowClick();
        if (!to) return;
        // It slides to its place from where it was let go.
        droppedAt(folder, { y: at.y - grab });
        latest.current.drop(folder, to);
      },
      { signal },
    );
    window.addEventListener("pointercancel", end, { signal });
    window.addEventListener(
      "keydown",
      (key) => {
        if (key.key !== "Escape" || !dragging) return;
        key.preventDefault();
        key.stopPropagation();
        end();
        // The button is still down: the click that ends it opens nothing.
        window.addEventListener("pointerup", swallowClick, { capture: true, once: true });
      },
      { signal, capture: true },
    );
  };
}
