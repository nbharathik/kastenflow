// Picking a range of cells by pressing on one and dragging over others, and
// filling cells down by dragging the corner of what is picked. Both follow the
// pointer, scroll the table while it is past an edge, and stop at Escape. A
// drag never starts an edit: the click that ends it goes no further.

import { useCallback, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";

import { nudge, SLOP, swallowClick } from "../../../../ui/pointer-drag";
import { HEAD_HEIGHT, useLatest } from "./context";
import type { CellAt } from "./grid";
import type { Grid } from "./useGrid";

/** What a press is left to: controls in a cell, an open editor, and rows that are dragged themselves. */
const NOT_A_CELL = "button, input, textarea, [role='button'], [draggable='true'], .is-editing";

/** The cell an element is in, read from its id (Row's cellId). */
export function cellAt(el: Element | null): CellAt | null {
  const found = /-(\d+)-(\d+)$/.exec(el?.closest(".kasten-table-cell[id]")?.id ?? "");
  return found ? { row: Number(found[1]), col: Number(found[2]) } : null;
}

/** The cell under a point, which is first brought inside the rows in view. */
function cellUnder(scroller: HTMLElement, x: number, y: number, target: EventTarget | null): CellAt | null {
  const box = scroller.getBoundingClientRect();
  if (box.width === 0 || !document.elementFromPoint) return cellAt(target instanceof Element ? target : null);
  const within = (n: number, from: number, to: number) => Math.max(from, Math.min(to, n));
  const left = within(x, box.left + 1, box.left + scroller.clientWidth - 2);
  const top = within(y, box.top + HEAD_HEIGHT + 1, box.top + scroller.clientHeight - 2);
  const hit = document.elementFromPoint(left, top);
  return hit && scroller.contains(hit) ? cellAt(hit) : null;
}

export interface CellDrag {
  onPointerDown(event: ReactPointerEvent<HTMLElement>): void;
  /** The last row a drag of the corner reaches now, or null. */
  fillTo: number | null;
}

export function useCellDrag(scroller: RefObject<HTMLElement | null>, grid: Grid, fill: (to: number) => void): CellDrag {
  const [fillTo, setFillTo] = useState<number | null>(null);
  const latest = useLatest({ grid, fill });

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const el = scroller.current;
      const pressed = event.target as Element;
      // A finger scrolls the table; it picks by its taps.
      if (!el?.contains(pressed) || event.button !== 0 || event.pointerType === "touch" || event.shiftKey || event.ctrlKey || event.metaKey) return;
      const filling = pressed.closest(".kasten-table-corner") !== null;
      if (!filling && pressed.closest(NOT_A_CELL)) return;
      const from = cellAt(pressed);
      const { box } = latest.current.grid;
      if (!from || (filling && !box)) return;
      if (filling) event.preventDefault();

      const start = { x: event.clientX, y: event.clientY };
      let at = { ...start, target: event.target as EventTarget | null };
      let dragging = false;
      let to: number | null = null;
      let frame = 0;

      const follow = () => {
        const over = cellUnder(el, at.x, at.y, at.target);
        if (!over) return;
        if (filling) {
          to = over.row > box!.bottom ? over.row : null;
          setFillTo(to);
        } else latest.current.grid.extendTo(over);
      };
      const scroll = () => {
        const edges = el.getBoundingClientRect();
        // Only past an edge: a drag along the first row is not a wish to scroll.
        const down = at.y < edges.top + HEAD_HEIGHT || at.y > edges.bottom ? nudge(el, "y", at.y) : false;
        const across = !filling && (at.x < edges.left || at.x > edges.right) ? nudge(el, "x", at.x) : false;
        if (down || across) follow();
        frame = requestAnimationFrame(scroll);
      };
      const begin = () => {
        dragging = true;
        if (!filling) latest.current.grid.select(from);
        latest.current.grid.focus();
        frame = requestAnimationFrame(scroll);
      };
      const move = (e: PointerEvent) => {
        at = { x: e.clientX, y: e.clientY, target: e.target };
        if (!dragging) {
          if (Math.hypot(at.x - start.x, at.y - start.y) < SLOP) return;
          // A press on a title that slips a little still opens the page.
          const over = from.col === 0 && !filling ? cellUnder(el, at.x, at.y, at.target) : null;
          if (over && over.row === from.row && over.col === from.col) return;
          begin();
        }
        follow();
      };
      const end = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
        window.removeEventListener("keydown", key, true);
        if (filling) setFillTo(null);
      };
      const up = () => {
        end();
        if (!dragging) return;
        swallowClick();
        if (filling && to !== null) latest.current.fill(to);
      };
      const cancel = () => {
        end();
        if (!filling && dragging) latest.current.grid.unrange();
      };
      const key = (e: KeyboardEvent) => {
        if (e.key !== "Escape" || !dragging) return;
        e.preventDefault();
        e.stopPropagation();
        cancel();
        // The button is still down: letting go of it is no click on a cell.
        window.addEventListener("pointerup", swallowClick, { once: true });
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("keydown", key, true);
    },
    [scroller, latest],
  );

  return { onPointerDown, fillTo };
}
