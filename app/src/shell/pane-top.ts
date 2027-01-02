// What scrolls in a pane, and the way back to the top of it: a press on the name of what is open, in the row above (TopBar.tsx).

import { scrollMotion } from "../lib/motion";
import { firstVisible } from "./visible-dom";

/** The box that scrolls in the tab shown. A page scrolls in a box of its own. */
export function scrollerIn(pane: ParentNode): HTMLElement | null {
  const view = firstVisible<HTMLElement>("[data-scroll-root]", pane);
  return view?.querySelector<HTMLElement>(":scope > .kasten-page > .kasten-page-main") ?? view;
}

export function toTop(paneId: string): void {
  const pane = document.querySelector(`[data-pane-id="${CSS.escape(paneId)}"]`);
  if (pane) scrollerIn(pane)?.scrollTo({ top: 0, behavior: scrollMotion() });
}
