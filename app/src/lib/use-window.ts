// Draws only the rows of a long list that are on screen (and a few beyond),
// for rows of one fixed height inside the pane's scroller. The rest of the
// list is two blank spacers, so the scroll bar and the position stay true.

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { atOnce } from "./at-once";

/** Rows drawn above and below the ones on screen. */
const OVERSCAN = 6;
/** The height taken for the pane when it cannot be measured. */
const FALLBACK_VIEW = 800;

export interface Windowed<E extends HTMLElement = HTMLUListElement> {
  list: RefObject<E | null>;
  /** The rows to draw: `start` up to, not including, `end`. */
  range: { start: number; end: number };
  /** Scrolls row `index` into view and draws it, ahead of the scroll event that would. */
  reveal(index: number): void;
  /** Looks again at which rows are in view, for a change that this cannot see: something above the list grew or went. */
  measure(): void;
  /** Blank space where the rows before and after the range would be, in pixels. */
  before: number;
  after: number;
}

const scrolls = (box: HTMLElement) => /auto|scroll/.test(getComputedStyle(box).overflowY);

/** What scrolls a list: the pane's scroller, a page's own, a view's box marked `data-scroll-rows` or `data-scroll-list`, or else the nearest box that scrolls. */
export function scrollerOf(el: HTMLElement | null): HTMLElement | null {
  // A page scrolls by itself, but not in the side peek, where what is around it does.
  const page = el?.closest<HTMLElement>(".kasten-page-main");
  const root = el?.closest<HTMLElement>("[data-scroll-root], [data-scroll-rows], [data-scroll-list]");
  if (page && !(root && page.contains(root)) && scrolls(page)) return page;
  if (root) return root;
  for (let box = el?.parentElement ?? null; box; box = box.parentElement) if (scrolls(box)) return box;
  return null;
}

/** Where the list starts inside its scroller, in pixels. */
function offsetIn(el: HTMLElement, scroller: HTMLElement | null): number {
  if (!scroller) return 0;
  return el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
}

/** `top` and `bottom` are what covers the view's edges (a sticky header, a bar), which `reveal` keeps clear of. */
export function useWindow<E extends HTMLElement = HTMLUListElement>(count: number, rowHeight: number, enabled: boolean, { top: coveredTop = 0, bottom: coveredBottom = 0 } = {}): Windowed<E> {
  const list = useRef<E>(null);
  const visible = Math.ceil(FALLBACK_VIEW / rowHeight);
  const [range, setRange] = useState({ start: 0, end: Math.min(count, visible + OVERSCAN) });
  const clamp = useCallback((start: number, end: number) => ({ start: Math.max(0, Math.min(start, count)), end: Math.max(0, Math.min(end, count)) }), [count]);

  const measure = useCallback(() => {
    const el = list.current;
    if (!el || !enabled) return;
    const scroller = scrollerOf(el);
    const height = scroller?.clientHeight || FALLBACK_VIEW;
    const first = Math.floor(((scroller?.scrollTop ?? 0) - offsetIn(el, scroller)) / rowHeight);
    const next = clamp(first - OVERSCAN, first + Math.ceil(height / rowHeight) + OVERSCAN);
    setRange((was) => (was.start === next.start && was.end === next.end ? was : next));
  }, [clamp, enabled, rowHeight]);

  useLayoutEffect(() => {
    if (!enabled) return;
    measure();
    const scroller = scrollerOf(list.current);
    scroller?.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    // The pane may grow without the window, and what stands above the list may push it down: every box round the list tells.
    const watch = new ResizeObserver(atOnce(measure));
    for (let box: HTMLElement | null = list.current; box; box = box === scroller ? null : box.parentElement) watch.observe(box);
    return () => {
      watch.disconnect();
      scroller?.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [enabled, measure]);

  const reveal = useCallback(
    (index: number) => {
      const el = list.current;
      if (!el) return;
      const scroller = scrollerOf(el);
      if (scroller) {
        const top = offsetIn(el, scroller) + index * rowHeight;
        const height = scroller.clientHeight || FALLBACK_VIEW;
        if (top - coveredTop < scroller.scrollTop) scroller.scrollTop = top - coveredTop;
        else if (top + rowHeight + coveredBottom > scroller.scrollTop + height) scroller.scrollTop = top + rowHeight + coveredBottom - height;
      }
      const half = Math.ceil(visible / 2) + OVERSCAN;
      // Drawn already: the scroll itself brings the rest.
      setRange((was) => (index >= was.start && index < was.end ? was : clamp(index - half, index + half)));
    },
    [clamp, rowHeight, visible, coveredTop, coveredBottom],
  );

  if (!enabled) return { list, range: { start: 0, end: count }, reveal, measure, before: 0, after: 0 };
  const end = Math.min(range.end, count);
  const start = Math.min(range.start, end);
  return { list, range: { start, end }, reveal, measure, before: start * rowHeight, after: (count - end) * rowHeight };
}
