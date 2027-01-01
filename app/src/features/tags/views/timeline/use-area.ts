// The part of a box that scrolls both ways which is in view, with room around
// it. It moves in steps, so most scrolling changes nothing and draws nothing.

import { useCallback, useLayoutEffect, useState, type RefObject } from "react";

import { atOnce } from "../../../../lib/at-once";
import type { Area } from "./place";

/** How far the area moves at a time, and the least room it keeps beyond each edge. */
const STEP = 240;
/** The size taken for a box that cannot be measured. */
const FALLBACK = { width: 1200, height: 800 };

const span = (at: number, size: number) => [(Math.floor(at / STEP) - 1) * STEP, (Math.ceil((at + size) / STEP) + 1) * STEP] as const;

/** Null until the box is on the page and its place is set. `changes` is what may move the place without a scroll. */
export function useArea(scroller: RefObject<HTMLElement | null>, changes: unknown): Area | null {
  const [area, setArea] = useState<Area | null>(null);
  const measure = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    const [left, right] = span(el.scrollLeft, el.clientWidth || FALLBACK.width);
    const [top, bottom] = span(el.scrollTop, el.clientHeight || FALLBACK.height);
    setArea((was) => (was && was.left === left && was.right === right && was.top === top && was.bottom === bottom ? was : { left, right, top, bottom }));
  }, [scroller]);
  useLayoutEffect(measure, [measure, changes]);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.addEventListener("scroll", measure, { passive: true });
    const watch = new ResizeObserver(atOnce(measure));
    watch.observe(el);
    return () => {
      watch.disconnect();
      el.removeEventListener("scroll", measure);
    };
  }, [scroller, measure]);
  return area;
}
