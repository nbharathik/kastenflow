// A page opened with the mouse takes the keys: Page Down, Space and the
// arrows scroll it, not the list it was picked from. Whoever types or moves
// by keys keeps the focus where it is.

import { useEffect, useRef, type RefObject } from "react";

import { useWorkspace } from "../features/workspace/store";
import { focusIsFree } from "../lib/focus";
import { byKeyboard } from "../ui/last-input";

/** Looked for this long: the first page of a day also loads its editor, which takes a slow computer its time. */
const WAIT_MS = 20_000;

const PAGE = ":scope > .kasten-page, :scope > .kasten-journal .kasten-journal-page > :is(.kasten-page, .kasten-journal-blank)";
/** The page shown in a view: its own, or the journal's day. */
const pageIn = (root: HTMLElement | null) => root?.querySelector<HTMLElement>(PAGE) ?? null;
/** What scrolls in it. */
const scrollerOf = (page: HTMLElement) => (page.matches(".kasten-page") ? page.querySelector<HTMLElement>(":scope > .kasten-page-main") : page);

/** A list that was moved in by keys and then clicked still counts as reached by keys: what was pressed last decides. */
const clickedList = (held: Element | null): boolean => !byKeyboard() && held?.matches("[data-list-keys]") === true;

/** Moves the focus into `root` whenever another place is shown in it. `opened`: also as it first shows (a tab just opened). */
export function useFocusOnOpen(root: RefObject<HTMLElement | null>, place: string, isPage: boolean, opened: boolean): void {
  const last = useRef<string | null>(null);
  useEffect(() => {
    const was = last.current;
    const first = was === null;
    if (was === place) return;
    last.current = place;
    if (first && !opened) return;
    const until = performance.now() + WAIT_MS;
    // The page before stays until this one is read, and what has the focus in it would lose it then.
    const before = first ? null : pageIn(root.current);
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = (drawn: boolean) => {
      frame = 0;
      timer = undefined;
      const el = root.current;
      const held = document.activeElement;
      if (!el) return;
      // A link in the page before was followed: it goes with that page.
      const leaving = before?.contains(held) === true;
      if (!leaving && (!(focusIsFree() || clickedList(held)) || el.contains(held) || held?.closest('[role="dialog"], [role="menu"]'))) return;
      // The pane that is in use, or the only one.
      const { layout } = useWorkspace.getState();
      if (layout.panes.length > 1 && el.closest<HTMLElement>("[data-pane-id]")?.dataset.paneId !== layout.focus) return;
      // What scrolls: a page's own box, else the pane's.
      const page = isPage ? pageIn(el) : null;
      const to = isPage ? (page && page !== before ? scrollerOf(page) : null) : el;
      if (!to) {
        if (performance.now() < until) again();
        return;
      }
      // Taking the focus makes the browser lay the page out there and then, and for its new look once more when the frame is
      // drawn: half a second on a long page. So the frame with the page in it is drawn first, and then only the focus moves.
      if (!drawn) {
        timer = setTimeout(() => look(true));
        return;
      }
      if (!to.hasAttribute("tabindex")) to.tabIndex = -1;
      to.dataset.focusRests = "";
      to.focus({ preventScroll: true });
    };
    const again = () => (frame = requestAnimationFrame(() => look(false)));
    again();
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      // Hidden, or started twice, before it was done: it looks again when it is back.
      if (frame !== 0 || timer !== undefined) last.current = was;
    };
    // Only where it goes matters, not how it came.
  }, [root, place]);
}
