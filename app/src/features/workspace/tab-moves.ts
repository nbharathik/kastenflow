// Dragging a tab to another pane, or out to a pane of its own. The tab
// itself moves, so it keeps its page, its steps back and forward, and its
// pin. Pure.

import { MAX_PANES, samePlace, withPane, type Layout, type Pane, type Tab } from "./layout";
import { closePane, moveTab, paneBeside, pinnedFirst, split, takenFrom } from "./tabs";

/** The pane `paneId` and its tab `tabId`, when both are there. */
function found(layout: Layout, paneId: string, tabId: string): { pane: Pane; tab: Tab } | null {
  const pane = layout.panes.find((p) => p.id === paneId);
  const tab = pane?.tabs.find((t) => t.id === tabId);
  return pane && tab ? { pane, tab } : null;
}

/** The layout with a tab lifted out of its pane, which closes when that was its only one. */
function lifted(layout: Layout, pane: Pane, tabId: string): Layout {
  if (pane.tabs.length > 1) return withPane(layout, pane.id, (p) => takenFrom(p, tabId));
  return closePane(withPane(layout, pane.id, (p) => ({ ...p, tabs: [] })), pane.id);
}

/** Puts a tab in a pane at `index`, shown. One there with the same page gives way to it, so a page is not twice in a pane. */
function put(layout: Layout, paneId: string, tab: Tab, index: number): Layout {
  const change = (pane: Pane): Pane => {
    const twin = pane.tabs.findIndex((t) => samePlace(t.place, tab.place));
    const moved = pane.tabs[twin]?.pinned ? { ...tab, pinned: true } : tab;
    const rest = pane.tabs.filter((_, i) => i !== twin);
    const at = twin >= 0 && twin < index ? index - 1 : index;
    return { ...pane, tabs: pinnedFirst([...rest.slice(0, at), moved, ...rest.slice(at)]), active: tab.id };
  };
  return { ...withPane(layout, paneId, change), focus: paneId };
}

/** Moves a tab to `index` in another pane (after its tabs by default), or within its own, and shows it there. */
export function moveTabTo(layout: Layout, fromId: string, tabId: string, toId: string, index = Infinity): Layout {
  if (fromId === toId) return moveTab(layout, fromId, tabId, index);
  const from = found(layout, fromId, tabId);
  if (!from || !layout.panes.some((p) => p.id === toId)) return layout;
  return put(lifted(layout, from.pane, tabId), toId, from.tab, index);
}

/** Moves a tab out to a new pane right of the pane `besideId`; with as many panes as fit, into the one next to it. A pane's
 * only tab dropped on that pane's own edge stays, and its page opens beside it. */
export function splitOff(layout: Layout, fromId: string, tabId: string, besideId: string): Layout {
  const from = found(layout, fromId, tabId);
  if (!from || !layout.panes.some((p) => p.id === besideId)) return layout;
  if (fromId === besideId && from.pane.tabs.length === 1) return split({ ...layout, focus: besideId }, from.tab.place);
  const rest = lifted(layout, from.pane, tabId);
  const index = rest.panes.findIndex((p) => p.id === besideId);
  if (rest.panes.length < MAX_PANES) return paneBeside(rest, index, from.tab);
  return put(rest, (rest.panes[index + 1] ?? rest.panes[index - 1]!).id, from.tab, Infinity);
}
