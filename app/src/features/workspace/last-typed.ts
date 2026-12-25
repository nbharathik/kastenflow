// Hears where the person types: in a page, with the caret, or in a whiteboard,
// a deck or another file with an editor of its own. The key that goes back
// there is in go-typed.ts.

import { typedPage } from "./page/open-page";
import { typedAt } from "./page/typed-spots";
import { useWorkspace } from "./store";
import type { Place } from "./tabs";

/** A field where words are written, and not a box that filters or names something beside them. */
const WRITES = ".ProseMirror, .kasten-page-title, .cm-content, .ks-editor [contenteditable='true'], .ks-notes-text, .kasten-board textarea, .kasten-board [contenteditable='true']";

/** What a tab shows, without the panels beside it. */
const TAB = ".kasten-pane [data-scroll-root]";

/** The editor takes a letter in a moment after it is heard: the caret is read again then. */
const SETTLE_MS = 40;
let settle: ReturnType<typeof setTimeout> | undefined;

/** Hears typing anywhere in the window. */
export function hearTyping(event: Event): void {
  const el = event.target;
  if (!(el instanceof HTMLElement) || !el.closest(WRITES)) return;
  const file = fileInFront(el);
  if (file) return typedAt({ place: file, caret: null });
  // A page's text knows its page, also in a peek, the side stack or the journal.
  const page = typedPage();
  if (page) {
    typedAt({ place: { view: "page", path: page.path }, caret: page.caret });
    clearTimeout(settle);
    settle = setTimeout(() => {
      const now = typedPage();
      if (now?.path === page.path) typedAt({ place: { view: "page", path: now.path }, caret: now.caret });
    }, SETTLE_MS);
    return;
  }
  const { place } = useWorkspace.getState();
  if (place.view === "page" && place.path && el.closest(TAB)) typedAt({ place: { view: "page", path: place.path }, caret: null });
}

/** The file with an editor of its own (a whiteboard, a deck, a LaTeX document) that the tab in front shows, when `el` is in it:
 * a card written in on a board is a place on that board. */
export function fileInFront(el: Element | null): (Place & { path: string }) | null {
  const { place } = useWorkspace.getState();
  if (!place.path || place.view === "page" || place.view === "journal") return null;
  return !el || el === document.body || el.closest(TAB) ? { ...place, path: place.path } : null;
}
