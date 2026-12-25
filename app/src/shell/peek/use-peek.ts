// What both peeks do besides showing a page: name it once its own title has
// scrolled away, and have the next and the previous one of the list ready.

import { useCallback, useEffect, useRef, useState, type RefObject, type UIEvent } from "react";

import { besideAt } from "../../features/peek/order";
import { warmPage } from "../../features/peek/warm";
import { openKind } from "../../features/workspace/open-kind";
import { focusIsLost } from "../../ui/place";
import { firstVisible } from "../visible-dom";

/** The title of a page ends about this far down. */
const TITLE_END = 72;

/** Whether the bar names the page: a whiteboard or a PDF always, a page while its own title is out of sight. */
export function usePeekTitle(path: string): { away: boolean; onScroll: (event: UIEvent<HTMLElement>) => void } {
  const [scrolled, setScrolled] = useState<string | null>(null);
  const onScroll = useCallback(
    (event: UIEvent<HTMLElement>) => {
      const box = event.target as HTMLElement;
      if (box.classList?.contains("kasten-page-main")) setScrolled(box.scrollTop > TITLE_END ? path : null);
    },
    [path],
  );
  return { away: openKind(path) !== "page" || scrolled === path, onScroll };
}

/** A page that is slow to read is waited for this long. */
const DRAWN_MS = 5000;

/** Going on to another page with the keys in the text of this one (its next, a link): the keys go along, so that they scroll what is shown now. */
export function useKeysGoAlong(body: RefObject<HTMLElement | null>, path: string): void {
  const last = useRef(path);
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    if (!body.current?.contains(document.activeElement)) return;
    const until = performance.now() + DRAWN_MS;
    // The page before stays until the next one is there, and the focus is lost with it.
    let frame = requestAnimationFrame(function look() {
      const page = body.current && firstVisible<HTMLElement>(".kasten-page-main", body.current);
      if (!focusIsLost()) {
        if (body.current?.contains(document.activeElement) && performance.now() < until) frame = requestAnimationFrame(look);
      } else if (page) {
        page.tabIndex = -1;
        page.dataset.focusRests = "";
        page.focus({ preventScroll: true });
      } else if (performance.now() < until) frame = requestAnimationFrame(look);
    });
    return () => cancelAnimationFrame(frame);
  }, [body, path]);
}

/** The page has to be there first; then its neighbours are read. */
const AFTER_MS = 150;

export function useNeighboursReady(path: string): void {
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const step of [1, -1]) {
        const next = besideAt(step);
        if (next) void warmPage(next);
      }
    }, AFTER_MS);
    return () => clearTimeout(timer);
  }, [path]);
}
