// A pane that closes takes the focus with it. The pane that has its place gets
// it, so the next key goes on there and not to nothing.

import { useEffect, useRef, type RefObject } from "react";

import { firstVisible } from "./visible-dom";

/** Gives the focus to the pane in use when one of `ids` has gone and nothing has the focus. */
export function useFocusAfterPane(row: RefObject<HTMLElement | null>, ids: string, inUse: string): void {
  const last = useRef(ids);
  useEffect(() => {
    const now = ids.split(" ");
    const gone = last.current.split(" ").some((id) => !now.includes(id));
    last.current = ids;
    if (!gone || (document.activeElement && document.activeElement !== document.body)) return;
    const pane = row.current?.querySelector<HTMLElement>(`[data-pane-id="${CSS.escape(inUse)}"]`);
    const view = pane && firstVisible<HTMLElement>("[data-scroll-root]", pane);
    // A page scrolls in its own box.
    const to = view?.querySelector<HTMLElement>(":scope > .kasten-page > .kasten-page-main") ?? view;
    if (!to) return;
    if (!to.hasAttribute("tabindex")) to.tabIndex = -1;
    to.dataset.focusRests = "";
    to.focus({ preventScroll: true });
  }, [row, ids, inUse]);
}
