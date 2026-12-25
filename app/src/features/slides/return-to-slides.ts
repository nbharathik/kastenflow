// Coming back to Slides: the word in the sidebar and "Go to Slides" always open the page with every deck, like the other words there. A deck
// chosen on that page goes on in the tab it is open in, and a deck's own tab is never turned into the page (its view and its assistant would
// be lost).

import { type OpenHow, useWorkspace } from "../workspace/store";
import { type Layout, activeTab, focusedPane } from "../workspace/tabs";

export interface DeckTab {
  paneId: string;
  tabId: string;
  path: string;
}

const isDeck = (place: { view: string; path?: string | undefined }): place is { view: string; path: string } => place.view === "slides" && Boolean(place.path);

/** The deck tabs that are open, the focused pane's first and each pane's shown tab ahead of its others. */
export function deckTabs(layout: Layout): DeckTab[] {
  const focused = focusedPane(layout);
  const panes = [focused, ...layout.panes.filter((p) => p !== focused)];
  const found: DeckTab[] = [];
  for (const pane of panes) {
    const shown = activeTab(pane);
    for (const tab of [shown, ...pane.tabs.filter((t) => t !== shown)]) {
      if (isDeck(tab.place)) found.push({ paneId: pane.id, tabId: tab.id, path: tab.place.path });
    }
  }
  return found;
}

/** The open tab of this deck, if there is one. */
export const tabOfDeck = (layout: Layout, path: string): DeckTab | undefined => deckTabs(layout).find((t) => t.path === path);

/** Brings the deck's open tab forward. Answers whether there was one. */
export function focusDeck(path: string): boolean {
  const ws = useWorkspace.getState();
  const tab = tabOfDeck(ws.layout, path);
  if (!tab) return false;
  ws.selectTab(tab.paneId, tab.tabId);
  return true;
}

/**
 * Goes to the page of all decks. From inside a deck it opens in a tab of its own, or in the pane's tab that has it already; otherwise as asked.
 * A click with Ctrl, Shift or Alt asks for a place, and gets it.
 */
export function goToSlides(how: OpenHow = "here"): void {
  const ws = useWorkspace.getState();
  if (how !== "here" || !isDeck(ws.place)) return ws.go({ view: "slides" }, how);
  const pane = focusedPane(ws.layout);
  const home = pane.tabs.find(({ place }) => place.view === "slides" && !place.path);
  if (home) ws.selectTab(pane.id, home.id);
  else ws.go({ view: "slides" }, "tab");
}

/** Goes on with a deck: its open tab comes forward, or it opens where the click asked. */
export function continueDeck(path: string, how: OpenHow = "here"): void {
  if (how === "here" && focusDeck(path)) return;
  useWorkspace.getState().openPath(path, how);
}
