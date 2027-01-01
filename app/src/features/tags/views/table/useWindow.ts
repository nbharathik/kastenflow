// Row windowing: only the rows in view (and a few either side) are drawn,
// so a tag with thousands of notes scrolls as lightly as one with ten. The
// span changes once per row scrolled, not per pixel.

import { useLayoutEffect, useRef, useState, type RefObject } from "react";

import { atOnce } from "../../../../lib/at-once";
import { whenIdle } from "../../../../lib/idle";
import { HEAD_HEIGHT, ROW_HEIGHT } from "./context";
import { BARELY, overscanFor, windowOf, type Span } from "./grid";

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
 * rows. At first those in view; the ones around them once the window rests. */
export function useWindow(scroller: RefObject<HTMLElement | null>, count: number, rowHeight: number = ROW_HEIGHT): Span {
  const [span, setSpan] = useState(() => windowOf(0, 0, rowHeight, count, BARELY));
  const last = useRef<number | null>(null);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let height = el.clientHeight;
    let stop = () => {};
    const draw = (more: readonly [number, number]) => {
      const next = windowOf(el.scrollTop, height - HEAD_HEIGHT, rowHeight, count, ...more);
      last.current = el.scrollTop;
      setSpan((current) => (same(current, next) ? current : next));
      // Drawn in a hurry: the rows around them once the window rests.
      stop();
      stop = more[0] === BARELY && more[1] === BARELY ? whenIdle(update) : () => {};
    };
    const update = () => draw(overscanFor(last.current ?? el.scrollTop, el.scrollTop, height));
    draw([BARELY, BARELY]);
    el.addEventListener("scroll", update, { passive: true });
    const grown = atOnce(update);
    const observer = new ResizeObserver(() => {
      // It tells the size once as it begins, which is the one known.
      if (el.clientHeight === height) return;
      height = el.clientHeight;
      grown();
    });
    observer.observe(el);
    return () => {
      stop();
      el.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, [scroller, count, rowHeight]);
  return span;
}
