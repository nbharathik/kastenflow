// A page that was opened takes the keys: Page Down, Space and the arrows
// scroll it, not the list it was picked from, by the mouse or by Enter. A peek
// opens no page and leaves the list its keys, and so does whoever types.

import { useEffect, useRef, type RefObject } from "react";

import { useWorkspace } from "../features/workspace/store";
import { focusIsFree } from "../lib/focus";
import { typingIn } from "../lib/keys";
import { goToPage } from "./parts";

/** Looked for this long: the first page of a day also loads its editor, which takes a slow computer its time. */
const WAIT_MS = 20_000;

const PAGE = ":scope > .kasten-page, :scope > .kasten-journal .kasten-journal-page > :is(.kasten-page, .kasten-journal-blank)";
/** The page shown in a view: its own, or the journal's day. */
const pageIn = (root: HTMLElement | null) => root?.querySelector<HTMLElement>(PAGE) ?? null;
/** What scrolls in it. */
const scrollerOf = (page: HTMLElement) => (page.matches(".kasten-page") ? page.querySelector<HTMLElement>(":scope > .kasten-page-main") : page);

/** A list, or a row of one: what was opened from it has the keys now. */
const inList = (held: Element | null): boolean => held?.closest("[data-list-keys]") != null && !typingIn(held);

/** Whether the focus is in a pane that is not in use: the keys would go to a page nobody means. */
function inOtherPane(held: Element | null): boolean {
  const pane = held?.closest<HTMLElement>("[data-pane-id]");
  return pane !== null && pane !== undefined && pane.dataset.paneId !== useWorkspace.getState().layout.focus;
}

/** When another pane is the one in use (one closed, one was gone back to), the keys go there with it. A pane that is new, one of `ids` only now, does so by itself once its page is there. */
export function useFocusOnPane(focus: string, ids: string): void {
  const last = useRef({ focus, ids });
  useEffect(() => {
    const was = last.current;
    last.current = { focus, ids };
    if (was.focus === focus || !was.ids.split(" ").includes(focus)) return;
    // A press in a pane gives its own focus first.
    const frame = requestAnimationFrame(() => {
      const held = document.activeElement;
      const pane = document.querySelector<HTMLElement>(`[data-pane-id="${CSS.escape(focus)}"]`);
      if (!pane || pane.contains(held) || held?.closest('[role="dialog"], [role="menu"]') || !(focusIsFree() || inOtherPane(held))) return;
      goToPage(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [focus, ids]);
}

/** Moves the focus into `root` whenever another place is shown in it. `opened`: also as it first shows (a tab just opened). */
export function useFocusOnOpen(root: RefObject<HTMLElement | null>, place: string, isPage: boolean, opened: boolean): void {
  const last = useRef<string | null>(null);
  // The page before, read as the new place is drawn: one that needs no reading (a day nobody wrote in) has taken its place by the time the effect runs.
  const left = useRef<{ place: string; page: HTMLElement | null } | null>(null);
  if (left.current?.place !== place) left.current = { place, page: pageIn(root.current) };
  useEffect(() => {
    const was = last.current;
    const first = was === null;
    if (was === place) return;
    last.current = place;
    if (first && !opened) return;
    const until = performance.now() + WAIT_MS;
    // The page before stays until this one is read, and what has the focus in it would lose it then.
    const before = first ? null : (left.current?.page ?? null);
    let frame = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const look = (drawn: boolean) => {
      frame = 0;
      timer = undefined;
      const el = root.current;
      const held = document.activeElement;
      if (!el) return;
      // A link in the page before was followed: it goes with that page.
      const leaving = before?.contains(held) === true || inOtherPane(held);
      // The view before this page left it on the pane's box, for want of anything better: the page has a better place.
      const resting = isPage && held === el;
      if (!leaving && !resting && (!(focusIsFree() || inList(held)) || el.contains(held) || held?.closest('[role="dialog"], [role="menu"]'))) return;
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
