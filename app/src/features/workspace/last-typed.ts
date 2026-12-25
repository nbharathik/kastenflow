// One key goes back to where you last typed, and the next press to the place
// before it: a page, with the caret where it was, or a whiteboard, a deck or
// another file with an editor of its own. A tab that shows it is brought
// forward; if it was closed, it opens in a new one, so that what is being
// read stays where it is.

import { isoDay } from "../../lib/dates";
import { openAtCaret } from "./page/jump";
import { typedPage } from "./page/open-page";
import { nextSpot, typedAt } from "./page/typed-spots";
import { useWorkspace } from "./store";
import { activeTab, focusedPane, type Place } from "./tabs";
import { noteAt } from "./tree";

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
function fileInFront(el: Element | null): (Place & { path: string }) | null {
  const { place } = useWorkspace.getState();
  if (!place.path || place.view === "page" || place.view === "journal") return null;
  return !el || el === document.body || el.closest(TAB) ? { ...place, path: place.path } : null;
}

/** A page that was trashed is no place any more; of other files the list says nothing here. */
const stillThere = (path: string) => !path.endsWith(".md") || noteAt(useWorkspace.getState().notes, path) !== undefined;

/** Whether a tab shows the file; the journal opened by its name shows today's page. */
const shows = (place: Place, path: string) => place.path === path || (place.view === "journal" && !place.path && path.endsWith(`/${isoDay(new Date())}.md`));

function here(): { path: string; caret: number | null } | null {
  const file = fileInFront(document.activeElement);
  return file ? { path: file.path, caret: null } : typedPage();
}

/** The key: to where something was last typed, then to the place before it. */
export function goToLastTyped(): void {
  const { layout, selectTab, openTab, openPath, toast } = useWorkspace.getState();
  const spot = nextSpot(here(), stillThere);
  if (spot === "none") return toast("You have not typed anything since the window opened");
  if (spot === "only") return toast("You have not typed anywhere else yet");
  const { place, caret } = spot;
  // The pane in use first, and in each pane the tab on show.
  const mine = focusedPane(layout);
  const panes = [mine, ...layout.panes.filter((p) => p !== mine)];
  const found =
    panes.map((pane) => ({ pane, tab: activeTab(pane) })).find(({ tab }) => shows(tab.place, place.path)) ??
    panes.flatMap((pane) => pane.tabs.map((tab) => ({ pane, tab }))).find(({ tab }) => shows(tab.place, place.path));
  const open = () => {
    if (found) selectTab(found.pane.id, found.tab.id);
    else if (place.view === "page") openPath(place.path, "tab");
    else openTab(place);
  };
  if (place.view === "page" && caret !== null) openAtCaret(place.path, caret, open);
  else open();
}
