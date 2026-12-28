// One key goes back to where you last typed, and the next press to the place
// before it: a page, with the caret where it was, or a whiteboard, a deck or
// another file with an editor of its own. A tab that shows it is brought
// forward; if it was closed, it opens in a new one, so that what is being
// read stays where it is.

import { isoDay } from "../../lib/dates";
import { pageOfPlace } from "../journal/day-path";
import { fileInFront } from "./last-typed";
import { openAtCaret } from "./page/jump";
import { typedPage } from "./page/open-page";
import { nextSpot } from "./page/typed-spots";
import { useWorkspace } from "./store";
import { activeTab, focusedPane, type Place } from "./tabs";
import { noteAt } from "./tree";

/** A page that was trashed is no place any more; of other files the list says nothing here. */
const stillThere = (path: string) => !path.endsWith(".md") || noteAt(useWorkspace.getState().notes, path) !== undefined;

/** Whether a tab shows the file; a journal opened by its name shows today's page. */
const shows = (place: Place, path: string) => place.path === path || (place.view === "journal" && pageOfPlace(place, isoDay(new Date())) === path);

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
