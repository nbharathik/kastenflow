// The Open menu, for every surface that lists something to open.
//
//   <a {...openMenuHandlers(place)}>   right-click shows the menu, middle-click opens a tab
//                                      and says what it opens (`data-opens`)
//   showOpenMenu(event, place)         the same from a handler of your own
//
// `place` is what `openPath` takes (a vault path) or what `go` takes (a
// place). `OpenMenuHost`, mounted once in the shell, draws the menu.

import type { MouseEvent } from "react";

import type { MenuItem } from "../Menu";
import { useOpenMenu, type OpenTarget } from "./store";
import { openAs, pathOf } from "./target";

export type { OpenTarget } from "./store";
export { copyLink, homeItem, linkItem, linkText, openEntries, openInEntry, openItems } from "./items";
export { OpenMenuHost } from "./OpenMenuHost";

/** Shows the Open menu at the pointer for `target`, in place of the browser's menu; `more` are items the list adds. */
export function showOpenMenu(event: { clientX: number; clientY: number; preventDefault(): void }, target: OpenTarget, more?: readonly MenuItem[]): void {
  event.preventDefault();
  useOpenMenu.getState().show(event.clientX, event.clientY, target, more);
}

/** The kinds of file that open as something of their own. */
const OPENS = /\.(md|canvas|pdf|deck|drawio)$/i;

/** Props for any element that stands for something to open: right-click
 * shows the Open menu, middle-click opens it in a new tab. Spread them on
 * the element next to its own click handler. `data-opens` names the file it
 * opens: the open button finds it by that, and a peek what comes next. What
 * it names is also got ready while the pointer rests on it (watch-ahead.ts).
 * `more` makes the items this list adds to the menu, as it opens. */
export function openMenuHandlers(target: OpenTarget, more?: () => readonly MenuItem[]) {
  const path = pathOf(target);
  return {
    "data-opens": path && !path.startsWith("#") && OPENS.test(path) ? path : undefined,
    "data-ahead": path,
    onContextMenu: (event: MouseEvent) => showOpenMenu(event, target, more?.()),
    onAuxClick: (event: MouseEvent) => {
      if (event.button !== 1) return;
      event.preventDefault();
      openAs(target, "tab");
    },
  };
}
