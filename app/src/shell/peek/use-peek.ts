// What both peeks do besides showing a page: take the keys along to the next
// one, and have the next and the previous one of the list ready.

import { useEffect, useRef, type RefObject } from "react";

import { besideAt } from "../../features/peek/order";
import { warmPage } from "../../features/peek/warm";
import { focusIsLost } from "../../ui/place";
import { firstVisible } from "../visible-dom";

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
