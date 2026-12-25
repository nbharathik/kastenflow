// A page opened with the mouse takes the keys: Page Down, Space and the
// arrows scroll it, not the list it was picked from. Whoever types or moves
// by keys keeps the focus where it is.

import { useEffect, useRef, type RefObject } from "react";

import { useWorkspace } from "../features/workspace/store";
import { focusIsFree } from "../lib/focus";

/** Looked for this long: a view may still be loading. */
const WAIT_MS = 4000;

/** What scrolls in a view: a page's own box, else the pane's. */
const scrollerIn = (root: HTMLElement) => root.querySelector<HTMLElement>(":scope > .kasten-page > .kasten-page-main");

/** Moves the focus into `root` whenever another place is shown in it. `opened`: also as it first shows (a tab just opened). */
export function useFocusOnOpen(root: RefObject<HTMLElement | null>, place: string, isPage: boolean, opened: boolean): void {
  const last = useRef<string | null>(null);
  useEffect(() => {
    const first = last.current === null;
    if (last.current === place) return;
    last.current = place;
    if (first && !opened) return;
    const until = performance.now() + WAIT_MS;
    let frame = 0;
    const look = () => {
      const el = root.current;
      const held = document.activeElement;
      if (!el || !focusIsFree() || el.contains(held) || held?.closest('[role="dialog"], [role="menu"]')) return;
      // The pane that is in use, or the only one.
      const { layout } = useWorkspace.getState();
      if (layout.panes.length > 1 && el.closest<HTMLElement>("[data-pane-id]")?.dataset.paneId !== layout.focus) return;
      const to = isPage ? scrollerIn(el) : el;
      if (!to) {
        if (performance.now() < until) frame = requestAnimationFrame(look);
        return;
      }
      if (!to.hasAttribute("tabindex")) to.tabIndex = -1;
      to.focus({ preventScroll: true });
    };
    frame = requestAnimationFrame(look);
    return () => cancelAnimationFrame(frame);
    // Only where it goes matters, not how it came.
  }, [root, place]);
}
