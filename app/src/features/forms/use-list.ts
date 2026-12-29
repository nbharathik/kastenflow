// A field with a list under it: ↓ and ↑ go through it, Enter takes the one
// that is marked, Escape shuts it. While nothing is marked Enter is not the
// field's: the form adds its entry. Drawn at the top of the page, so that
// nothing the form stands in cuts it off.

import { useCallback, useLayoutEffect, useState, type RefObject } from "react";

import { besideButton, windowSize } from "../../shell/menu-place";

const HIGHEST = 260;

export interface ListSpot {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

/** Where the list stands, kept under its field while the page scrolls or the list changes its length. */
export function useListSpot(open: boolean, field: RefObject<HTMLElement | null>, list: RefObject<HTMLElement | null>, length: number): ListSpot | null {
  const [spot, setSpot] = useState<ListSpot | null>(null);
  const place = useCallback(() => {
    const [anchor, box] = [field.current, list.current];
    if (!anchor || !box) return;
    const at = anchor.getBoundingClientRect();
    const next = besideButton(at, { width: at.width, height: Math.min(box.scrollHeight, HIGHEST) }, windowSize(), "left");
    setSpot({ left: next.left, top: next.top, width: at.width, maxHeight: Math.min(next.maxHeight, HIGHEST) });
  }, [field, list]);
  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place, length]);
  return open ? spot : null;
}
