// Row windowing: only the rows in view (and a few either side) are drawn,
// so a tag with thousands of notes scrolls as lightly as one with ten. The
// span changes once per row scrolled, not per pixel.

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import { atOnce } from "../../../../lib/at-once";
import { whenIdle } from "../../../../lib/idle";
import { HEAD_HEIGHT, ROW_HEIGHT } from "./context";
import { BARELY, overscanFor, windowOf, type Span } from "./grid";
import { paneOf, scrolledBy } from "./pane";

const same = (a: Span, b: Span) => a.start === b.start && a.end === b.end;

/** Where each table was scrolled to, so coming back to a tab finds its place. */
const scrolls = new Map<string, { top: number; left: number }>();
const MAX_SCROLLS = 50;

/** Keeps `scroller`'s place under `key` and puts it back on mount. Call it
 * before useWindow, which then draws the rows at the place put back. */
export function useScrollMemory(scroller: RefObject<HTMLElement | null>, key: string): void {
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const saved = scrolls.get(key);
    if (saved) {
      el.scrollTop = saved.top;
      el.scrollLeft = saved.left;
    }
    const keep = () => {
      scrolls.delete(key);
      scrolls.set(key, { top: el.scrollTop, left: el.scrollLeft });
      if (scrolls.size > MAX_SCROLLS) scrolls.delete(scrolls.keys().next().value!);
    };
    el.addEventListener("scroll", keep, { passive: true });
    return () => el.removeEventListener("scroll", keep);
  }, [scroller, key]);
}

/** Marks the scroller once it is scrolled across or down, for the sticky
 * title's and header's shadows; set on the element, so nothing redraws. */
export function useScrollEdges(scroller: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const mark = () => {
      el.toggleAttribute("data-scrolled-x", el.scrollLeft > 0);
      el.toggleAttribute("data-scrolled-y", el.scrollTop > 0);
    };
    mark();
    el.addEventListener("scroll", mark, { passive: true });
    return () => el.removeEventListener("scroll", mark);
  }, [scroller]);
}

/** The rows to draw in `scroller`, which holds the sticky header and then the
 * rows. At first those in view; the ones around them once the window rests.
 * In a page it is the page that brings them into view (pane.ts). */
export function useWindow(scroller: RefObject<HTMLElement | null>, count: number, rowHeight: number = ROW_HEIGHT): Span {
  const [span, setSpan] = useState(() => windowOf(0, 0, rowHeight, count, BARELY));
  const last = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const pane = paneOf(el);
    // Over the rows stands the header: always in the table's own box, and in a page until it has gone by.
    const over = pane === el ? 0 : HEAD_HEIGHT;
    let height = pane.clientHeight;
    let stop = () => {};
    const draw = (top: number, more: readonly [number, number]) => {
      const next = windowOf(top - over, height - HEAD_HEIGHT + over, rowHeight, count, ...more);
      last.current = top;
      setSpan((current) => (same(current, next) ? current : next));
      // Drawn in a hurry: the rows around them once the window rests.
      stop();
      stop = more[0] === BARELY && more[1] === BARELY ? whenIdle(update) : () => {};
    };
    const update = () => {
      const top = scrolledBy(el, pane);
      draw(top, overscanFor(last.current ?? top, top, height));
    };
    draw(scrolledBy(el, pane), [BARELY, BARELY]);
    pane.addEventListener("scroll", update, { passive: true });
    const grown = atOnce(update);
    const observer = new ResizeObserver(() => {
      // It tells the sizes once as it begins, which are those known.
      if (pane.clientHeight === height && scrolledBy(el, pane) === last.current) return;
      height = pane.clientHeight;
      grown();
    });
    // What stands over it in a page pushes it down: every box between the two tells.
    for (let box: HTMLElement | null = el; box; box = box === pane ? null : box.parentElement) observer.observe(box);
    return () => {
      stop();
      pane.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [scroller, count, rowHeight]);
  return span;
}
