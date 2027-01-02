// The part of a wide box that is in view, with room around it: across, by the
// box's own scrolling; up and down, by its own too, or by the page's for one
// that stands in a page. It moves in steps, so most scrolling changes nothing
// and draws nothing.

import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from "react";

import { atOnce } from "../../../../lib/at-once";
import { scrollerOf } from "../../../../lib/use-window";
import type { Area } from "./place";

/** How far the area moves at a time, and the least room it keeps beyond each edge. */
const STEP = 240;
/** The size taken for a box that cannot be measured. */
const FALLBACK = { width: 1200, height: 800 };

const span = (at: number, size: number) => [(Math.floor(at / STEP) - 1) * STEP, (Math.ceil((at + size) / STEP) + 1) * STEP] as const;

/** Null until the box is on the page and its place is set. `changes` is what may move the place without a scroll. */
export function useArea(box: RefObject<HTMLElement | null>, changes: unknown, inPage: boolean): Area | null {
  const [area, setArea] = useState<Area | null>(null);
  const page = useRef<HTMLElement | null>(null);
  const measure = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const pane = page.current;
    const [left, right] = span(el.scrollLeft, el.clientWidth || FALLBACK.width);
    const over = pane ? Math.max(0, pane.getBoundingClientRect().top - el.getBoundingClientRect().top) : el.scrollTop;
    const [top, bottom] = span(over, (pane ?? el).clientHeight || FALLBACK.height);
    setArea((was) => (was && was.left === left && was.right === right && was.top === top && was.bottom === bottom ? was : { left, right, top, bottom }));
  }, [box]);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const pane = (page.current = inPage ? scrollerOf(el) : null);
    el.addEventListener("scroll", measure, { passive: true });
    pane?.addEventListener("scroll", measure, { passive: true });
    const watch = new ResizeObserver(atOnce(measure));
    watch.observe(el);
    if (pane) watch.observe(pane);
    return () => {
      watch.disconnect();
      el.removeEventListener("scroll", measure);
      pane?.removeEventListener("scroll", measure);
    };
  }, [box, measure, inPage]);
  useLayoutEffect(measure, [measure, changes, inPage]);
  return area;
}
