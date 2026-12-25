// Columns put in order by dragging a header: a copy of it follows the pointer
// exactly and a line shows where it would land. Both are plain elements over
// the table, so neither the headers nor a row are drawn again until it is let
// go; then the view is saved once. Escape puts everything back. From the
// keyboard Alt+← and Alt+→ on a header move it one place.

import { useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { flushSync } from "react-dom";

import { cornerOf, settleCopy } from "../../../../lib/drop";
import { nudge, SLOP, swallowClick } from "../../../../ui/pointer-drag";
import type { Column } from "./columns";
import { useLatest } from "./context";

export interface ColumnDrag {
  start(event: ReactPointerEvent<HTMLElement>, index: number): void;
  key(event: ReactKeyboardEvent<HTMLElement>, index: number): void;
}

/** The place among the columns (1 is just after the title) whose left edge is nearest to `x`, measured from the table's start. */
export function dropPlace(widths: readonly number[], x: number): number {
  let edge = widths[0] ?? 0;
  let place = 1;
  for (let i = 1; i < widths.length; i++) {
    if (x > edge + widths[i]! / 2) place = i + 1;
    edge += widths[i]!;
  }
  return place;
}

const sum = (widths: readonly number[], to: number) => widths.slice(0, to).reduce((a, b) => a + b, 0);

/** `move` puts the column at `index` before the one at `place` (the number of columns: at the end). */
export function useColumnDrag(scroller: RefObject<HTMLElement | null>, columns: readonly Column[], widths: readonly number[], move: (index: number, place: number) => void): ColumnDrag {
  const latest = useLatest({ columns, widths, move });
  /** Ends the glide of the header let go last. */
  const arrive = useRef(() => {});

  return useMemo<ColumnDrag>(
    () => ({
      start(event, index) {
        const el = scroller.current;
        const head = event.currentTarget.closest<HTMLElement>(".kasten-table-th");
        if (!el || !head || index === 0 || event.button !== 0 || event.pointerType === "touch") return;
        arrive.current();
        const from = event.clientX;
        const box = head.getBoundingClientRect();
        let x = from;
        let ghost: HTMLElement | null = null;
        let line: HTMLElement | null = null;
        let place = index;
        let frame = 0;

        const draw = () => {
          if (!ghost || !line) return;
          const { widths } = latest.current;
          const table = el.getBoundingClientRect();
          ghost.style.transform = `translateX(${x - from}px)`;
          place = dropPlace(widths, x - table.left + el.scrollLeft);
          line.style.transform = `translateX(${sum(widths, place) - 1}px)`;
          // Where it stands now there is nothing to say.
          line.hidden = place === index || place === index + 1;
        };
        const scroll = () => {
          if (nudge(el, "x", x)) draw();
          frame = requestAnimationFrame(scroll);
        };
        const begin = () => {
          ghost = head.cloneNode(true) as HTMLElement;
          ghost.classList.add("is-ghost");
          ghost.setAttribute("aria-hidden", "true");
          Object.assign(ghost.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px` });
          line = document.createElement("div");
          line.className = "kasten-table-drop-line";
          line.style.height = `${Math.min(el.clientHeight, el.scrollHeight)}px`;
          line.style.top = `${el.scrollTop}px`;
          el.append(ghost, line);
          head.classList.add("is-lifted");
          document.body.classList.add("kasten-table-column-dragging");
          frame = requestAnimationFrame(scroll);
        };
        const onMove = (e: PointerEvent) => {
          x = e.clientX;
          if (!ghost) {
            if (Math.abs(x - from) < SLOP) return;
            begin();
          }
          draw();
        };
        const end = () => {
          cancelAnimationFrame(frame);
          window.removeEventListener("pointermove", onMove);
          window.removeEventListener("pointerup", up);
          window.removeEventListener("pointercancel", cancel);
          window.removeEventListener("keydown", key, true);
          line?.remove();
          document.body.classList.remove("kasten-table-column-dragging");
        };
        /** The copy glides to where its header now stands, which shows again as it arrives. */
        const settle = () => {
          if (ghost) arrive.current = settleCopy(ghost, cornerOf(ghost), head.isConnected ? cornerOf(head) : null, () => head.classList.remove("is-lifted"));
        };
        const up = () => {
          end();
          if (!ghost) return;
          swallowClick();
          if (place !== index && place !== index + 1) flushSync(() => latest.current.move(index, place));
          settle();
        };
        const cancel = () => {
          end();
          settle();
        };
        const key = (e: KeyboardEvent) => {
          if (e.key !== "Escape" || !ghost) return;
          e.preventDefault();
          e.stopPropagation();
          cancel();
          window.addEventListener("pointerup", swallowClick, { once: true });
        };
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", up);
        window.addEventListener("pointercancel", cancel);
        window.addEventListener("keydown", key, true);
      },
      key(event, index) {
        const by = event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
        if (by === 0 || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || index === 0) return;
        event.preventDefault();
        event.stopPropagation();
        const { columns, move } = latest.current;
        const to = index + by;
        if (to < 1 || to >= columns.length) return;
        const button = event.currentTarget;
        move(index, by < 0 ? to : to + 1);
        // Its header stands elsewhere now; the keys stay on it.
        requestAnimationFrame(() => button.isConnected && button.focus());
      },
    }),
    [scroller, latest],
  );
}
