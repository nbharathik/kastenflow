// Holds the line at the top of a PDF where it is while its pages change size
// under it (the pane gets another width, the zoom changes, a page's own size
// becomes known), and writes down where the reader stopped.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";

import { keepPlace, pixelsOf, placeAt } from "./reading-place";

/** How long after the last scroll the place is written down. */
const KEEP_MS = 300;

/** The sheet's pages, not the bars and popups drawn among them. */
export const pageEls = (sheet: HTMLElement) => sheet.querySelectorAll<HTMLElement>(":scope > .kasten-pdf-page");

/** Each page's top in what `root` scrolls, and its height. */
function laidOut(root: HTMLElement, sheet: HTMLElement) {
  const from = root.getBoundingClientRect().top - root.scrollTop;
  return [...pageEls(sheet)].map((page) => {
    const { top, height } = page.getBoundingClientRect();
    return { top: top - from, height };
  });
}

interface Reading {
  path: string;
  scroller: RefObject<HTMLElement | null>;
  sheet: RefObject<HTMLElement | null>;
  /** The open document; null until it is. */
  doc: object | null;
  scale: number;
  /** Whether the reader has gone back to where it was left: before that nothing is written down. */
  restored: RefObject<boolean>;
}

export interface ReadingPlace {
  goTo(place: number): void;
  /** The pages were scrolled. */
  scrolled(): void;
}

export function useReadingPlace({ path, scroller, sheet, doc, scale, restored }: Reading): ReadingPlace {
  /** What is at the top of the view (reading-place.ts), in which PDF, and the scroll set here to show it. */
  const at = useRef<{ path: string; place: number } | null>(null);
  const set = useRef(-1);
  const keeping = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hold = useCallback(() => {
    const root = scroller.current;
    const pages = sheet.current;
    if (!root || !pages || at.current?.path !== path || root.clientHeight === 0) return;
    const top = pixelsOf(laidOut(root, pages), at.current.place);
    if (top === null || Math.abs(top - root.scrollTop) < 1) return;
    root.scrollTop = top;
    set.current = root.scrollTop;
  }, [path, scroller, sheet]);

  // Another width or zoom makes every page another height. Before it is painted, the line that was at the top is there again.
  useLayoutEffect(hold, [hold, scale, doc]);
  // So does a page further up whose own size is known only once it is near.
  useEffect(() => {
    if (!doc || !sheet.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(hold);
    observer.observe(sheet.current);
    return () => observer.disconnect();
  }, [doc, hold, sheet]);

  const keepNow = useCallback(() => {
    if (keeping.current) clearTimeout(keeping.current);
    keeping.current = null;
    if (restored.current && at.current?.path === path) keepPlace(path, at.current.place);
  }, [path, restored]);
  useEffect(
    () => () => {
      if (keeping.current) keepNow();
    },
    [keepNow],
  );

  return useMemo(
    () => ({
      goTo(place) {
        at.current = { path, place };
        hold();
      },
      scrolled() {
        const root = scroller.current;
        const pages = sheet.current;
        // A scroll made to hold the place is no new place: rounding would add up while a pane's edge is dragged.
        if (!root || !pages || Math.abs(root.scrollTop - set.current) < 1) return;
        set.current = -1;
        at.current = { path, place: placeAt(laidOut(root, pages), root.scrollTop) };
        if (keeping.current) clearTimeout(keeping.current);
        keeping.current = setTimeout(keepNow, KEEP_MS);
      },
    }),
    [path, scroller, sheet, hold, keepNow],
  );
}
