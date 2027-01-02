// Tabs and panes: every note or view opens in a tab; up to three panes sit
// side by side, each with its own tabs. Opening, closing and picking them,
// as pure functions over the layout (`layout.ts`), so the store stays small
// and this stays easy to test. Back and forward are in `history.ts`.

import { journalOf } from "../journal/day-path";
import { closedTab, gone, handOn, openedFrom, pickedFrom, reachedFrom, renamePath, reopened } from "./history";
import { activeTab, currentTab, focusedPane, HOME, MAX_PANES, nextId, paneWith, samePlace, withPane, withTab, withTabs, type Layout, type Pane, type Place, type Tab } from "./layout";

export { canGoBack, canGoForward, dropPlaces, forgetPath, forgetPaths, goBack, goForward, renamePath, trail } from "./history";
export { activeTab, currentTab, focusedPane, HOME, MAX_PANES, samePlace } from "./layout";
export type { ClosedTab, CoreViewId, Layout, Pane, Place, Step, Tab, ViewId } from "./layout";

const MAX_CLOSED = 20;

/** A browser tab went to `url`: the tab's place says so without a step in its
 * way back (the page keeps its own history), so the tab reopens where it was. */
export function setWebUrl(layout: Layout, tabId: string, url: string): Layout {
  let found = false;
  const panes = layout.panes.map((pane) => ({
    ...pane,
    tabs: pane.tabs.map((tab) => {
      if (tab.id !== tabId || tab.place.view !== "web" || tab.place.url === url) return tab;
      found = true;
      return { ...tab, place: { ...tab.place, url } };
    }),
  }));
  return found ? { ...layout, panes } : layout;
}

/** A search tab looks for `query` now, so it reopens with it: no step in its way back. */
export function setSearchQuery(layout: Layout, tabId: string, query: string): Layout {
  const pane = layout.panes.find((p) => p.tabs.some((t) => t.id === tabId));
  const tab = pane?.tabs.find((t) => t.id === tabId);
  if (!pane || tab?.place.view !== "search" || (tab.place.query ?? "") === query) return layout;
  return withPane(layout, pane.id, (p) => withTab(p, tabId, (t) => ({ ...t, place: { view: "search", ...(query ? { query } : {}) } })));
}

/** Says what a tab shows once that is known better, with no step in its way back: a start screen that became what was
 * started there. Steps that lead to it, in any tab, follow; not so for a tab that is `alone` in going on. */
export function settlePlace(layout: Layout, tabId: string, place: Place, alone = false): Layout {
  const was = paneWith(layout, tabId)?.tabs.find((t) => t.id === tabId)?.place;
  if (!was || samePlace(was, place)) return layout;
  // A journal left on the day it was opened on: elsewhere it goes on being on today.
  const followed = !alone && was.path && place.path && was.view !== "journal" ? renamePath(layout, was.path, place.path) : layout;
  return withTabs(followed, (t) => (t.id === tabId ? { ...t, place } : t));
}

/** The page of the project that `place` shows one of the views of: the page itself, its overview, or a day of its journal. */
function projectShown({ view, path }: Place): string | null {
  if (view === "journal") {
    const folder = journalOf(path);
    return folder && `projects/${folder}/_project.md`;
  }
  return path && (view === "overview" || (view === "page" && path.endsWith("/_project.md"))) ? path : null;
}

/** With pages opening in new tabs (Settings), whether going from `current`
 * to `next` gets its own tab: a page, board, PDF or tag database does,
 * except the days of a journal, the views of a project and a board entered
 * from its parent board, which are moves within one place. A view such as the
 * Inbox does when it would take the place of a page, and not when it follows
 * another view. */
export function opensOwnTab(current: Place, next: Place): boolean {
  if (samePlace(current, next)) return false;
  if (!next.path) return Boolean(current.path);
  if (current.view === "journal" && next.view === "journal") return journalOf(current.path) !== journalOf(next.path);
  if (current.view === "boards" && next.view === "boards") return !current.path;
  const project = projectShown(next);
  return project === null || project !== projectShown(current);
}

/** A new tab for `place`, with the way back to the tab it is opened from. */
function newTab(place: Place, from?: Tab): Tab {
  return { id: nextId("t"), place, back: [], forward: [], pinned: false, ...(from ? openedFrom(from, place) : {}) };
}

const paneOf = (tab: Tab): Pane => ({ id: nextId("p"), tabs: [tab], active: tab.id });

export function initialLayout(place: Place = HOME): Layout {
  const pane = paneOf(newTab(place));
  return { panes: [pane], focus: pane.id, closed: [] };
}

/** Goes to `place` in the focused tab (or in the active tab of the pane
 * `paneId`), keeping the way back. */
export function navigate(layout: Layout, place: Place, paneId = layout.focus): Layout {
  const pane = layout.panes.find((p) => p.id === paneId) ?? focusedPane(layout);
  const tab = activeTab(pane);
  if (samePlace(tab.place, place)) return layout;
  return withPane(layout, pane.id, (p) => withTab(p, tab.id, (t) => gone(t, place)));
}

/** Shows a tab of a pane as the person came to it from the tab they were on: `arrive` puts the way back there on it. */
function show(layout: Layout, paneId: string, tabId: string, arrive: (tab: Tab, from: Tab) => Tab, from = currentTab(layout)): Layout {
  return { ...withPane(layout, paneId, (p) => ({ ...withTab(p, tabId, (t) => arrive(t, from)), active: tabId })), focus: paneId };
}

/** Opens `place` in a new tab after the active one, or selects the tab
 * already showing it in that pane. Back leads to the tab it was opened from. */
export function openTab(layout: Layout, place: Place, paneId = layout.focus): Layout {
  const pane = layout.panes.find((p) => p.id === paneId) ?? focusedPane(layout);
  const existing = pane.tabs.find((t) => samePlace(t.place, place));
  if (existing) return show(layout, pane.id, existing.id, reachedFrom);
  const tab = newTab(place, currentTab(layout));
  return { ...withPane(layout, pane.id, (p) => ({ ...p, tabs: after(p, p.active, tab), active: tab.id })), focus: pane.id };
}

/** A pane's tabs with `tab` after the one `tabId`, or after the pinned ones when that one is pinned. */
function after(pane: Pane, tabId: string, tab: Tab): Tab[] {
  const at = pane.tabs.findIndex((t) => t.id === tabId) + 1;
  return pinnedFirst([...pane.tabs.slice(0, at), tab, ...pane.tabs.slice(at)]);
}

/** Pinned tabs sit first. */
export const pinnedFirst = (tabs: readonly Tab[]): Tab[] => [...tabs.filter((t) => t.pinned), ...tabs.filter((t) => !t.pinned)];

/** Opens many places at once in the focused pane, after its tabs, each
 * once; those in `pinned` open pinned. The first one opened is shown. */
export function openTabs(layout: Layout, places: readonly Place[], pinned: readonly Place[] = []): Layout {
  const pane = focusedPane(layout);
  const fresh: Tab[] = [];
  const pins = new Set<string>();
  for (const place of places) {
    if (pane.tabs.some((t) => samePlace(t.place, place)) || fresh.some((t) => samePlace(t.place, place))) continue;
    const tab = newTab(place);
    if (pinned.some((p) => samePlace(p, place))) {
      tab.pinned = true;
      pins.add(tab.id);
    }
    fresh.push(tab);
  }
  const shown = fresh[0] ?? pane.tabs.find((t) => places.some((p) => samePlace(t.place, p)));
  if (!shown) return layout;
  return show(withPane(layout, pane.id, (p) => ({ ...p, tabs: pinnedFirst([...pane.tabs, ...fresh]) })), pane.id, shown.id, reachedFrom);
}

/** Closes the unpinned tabs after `tabId` in its pane. */
export function closeRight(layout: Layout, paneId: string, tabId: string): Layout {
  const pane = layout.panes.find((p) => p.id === paneId);
  const at = pane?.tabs.findIndex((t) => t.id === tabId) ?? -1;
  if (!pane || at < 0) return layout;
  return pane.tabs.slice(at + 1).reduce((next, tab) => (tab.pinned ? next : closeTab(next, paneId, tab.id)), layout);
}

/** Shows a tab picked by hand. Once its own steps are used up, Back leads to the tab whose place it took in that pane. */
export function selectTab(layout: Layout, paneId: string, tabId: string): Layout {
  const pane = layout.panes.find((p) => p.id === paneId);
  return pane ? show(layout, paneId, tabId, pickedFrom, activeTab(pane)) : layout;
}

export function focusPane(layout: Layout, paneId: string): Layout {
  return layout.panes.some((p) => p.id === paneId) ? { ...layout, focus: paneId } : layout;
}

/** Remembers tabs that close, for reopening: the last one given comes back
 * first. A pane with many tabs is remembered whole. */
const remembered = (layout: Layout, tabs: readonly Tab[]): Layout["closed"] => [...layout.closed, ...tabs.map(closedTab)].slice(-Math.max(MAX_CLOSED, tabs.length));

/** Closes a tab (pinned ones stay). A pane's last tab closes the pane, or
 * in the only pane goes home. */
export function closeTab(layout: Layout, paneId: string, tabId: string): Layout {
  const pane = layout.panes.find((p) => p.id === paneId);
  const tab = pane?.tabs.find((t) => t.id === tabId);
  if (!pane || !tab || tab.pinned) return layout;
  if (pane.tabs.length === 1 && layout.panes.length > 1) return closePane(layout, paneId);
  // Home would only come back as Home, and the next tab reopened would seem to be nothing.
  if (pane.tabs.length === 1 && samePlace(tab.place, HOME)) return layout;
  const closed = remembered(layout, [tab]);
  if (pane.tabs.length === 1) {
    const fresh = newTab(HOME);
    return { ...withPane(layout, paneId, () => ({ ...pane, tabs: [fresh], active: fresh.id })), closed };
  }
  const next = handOn(layout, (step) => step.tab === tabId);
  return { ...withPane(next, paneId, (p) => takenFrom(p, tabId)), closed };
}

/** A pane without one of its tabs (not its last); the one after it is shown in its place, or the one before. */
export function takenFrom(pane: Pane, tabId: string): Pane {
  const index = pane.tabs.findIndex((t) => t.id === tabId);
  const tabs = pane.tabs.filter((t) => t.id !== tabId);
  return { ...pane, tabs, active: pane.active === tabId ? tabs[Math.min(index, tabs.length - 1)]!.id : pane.active };
}

/** Reopens the last closed tab in the focused pane, with its way back and forward, or selects a tab there that shows its place, which is pinned then if the closed one was. */
export function reopenTab(layout: Layout): Layout {
  const last = layout.closed.at(-1);
  if (!last) return layout;
  const pane = focusedPane(layout);
  const from = activeTab(pane);
  const tab = reopened(last, from);
  const closed = layout.closed.slice(0, -1);
  const twin = pane.tabs.find((t) => samePlace(t.place, tab.place));
  if (twin) return { ...openTab(tab.pinned && !twin.pinned ? togglePin(layout, pane.id, twin.id) : layout, tab.place), closed };
  return { ...withPane(layout, pane.id, (p) => ({ ...p, tabs: after(p, from.id, tab), active: tab.id })), closed };
}

/** A new pane with `tab`, right of the one at `index`, of which it takes half the width. */
export function paneBeside(layout: Layout, index: number, tab: Tab): Layout {
  const from = layout.panes[index]!;
  const half = (from.size ?? 1) / 2;
  const pane = { ...paneOf(tab), size: half };
  const panes = [...layout.panes.slice(0, index), { ...from, size: half }, pane, ...layout.panes.slice(index + 1)];
  return { ...layout, panes, focus: pane.id };
}

/** Opens `place` in a pane to the right of the focused one: a new pane
 * while there are fewer than three, else a new tab in the next pane (from the
 * last pane, in the one before it: the page being read is never covered). */
export function split(layout: Layout, place: Place): Layout {
  const index = layout.panes.findIndex((p) => p.id === layout.focus);
  if (layout.panes.length < MAX_PANES) return paneBeside(layout, index, newTab(place, currentTab(layout)));
  const target = layout.panes[index + 1] ?? layout.panes[index - 1] ?? layout.panes[index]!;
  return openTab(layout, place, target.id);
}

/** Opens `place` in the pane to the right of the focused one, which takes
 * the focus: in a new tab beside the one there, or with `replace` in that
 * tab itself (a pinned tab keeps its page: a new tab is added after all).
 * A tab already showing it is selected. With no pane to the right, the
 * focused pane splits, as `split` does. */
export function openRight(layout: Layout, place: Place, replace = false): Layout {
  const index = layout.panes.findIndex((p) => p.id === layout.focus);
  const right = layout.panes[index + 1];
  if (!right) return split(layout, place);
  const shown = right.tabs.find((t) => samePlace(t.place, place));
  if (shown) return show(layout, right.id, shown.id, reachedFrom);
  if (replace && !activeTab(right).pinned) return { ...navigate(layout, place, right.id), focus: right.id };
  return openTab(layout, place, right.id);
}

/** Closes a pane with its tabs, pinned ones too. Reopening brings them back one by one, the one that was shown first. */
export function closePane(layout: Layout, paneId: string): Layout {
  if (layout.panes.length === 1) return layout;
  const index = layout.panes.findIndex((p) => p.id === paneId);
  const closing = layout.panes[index];
  // Tabs opened from the ones that close keep the way back past them.
  const left = (closing?.tabs ?? []).reduce((next, tab) => handOn(next, (step) => step.tab === tab.id), layout);
  // Its width goes to the pane beside it, on the left when there is one.
  const heir = Math.max(0, index - 1);
  const panes = left.panes
    .filter((p) => p.id !== paneId)
    .map((p, i) => (i === heir && closing ? { ...p, size: (p.size ?? 1) + (closing.size ?? 1) } : p));
  const focus = layout.focus === paneId ? panes[heir]!.id : layout.focus;
  const shown = (tab: Tab) => tab.id === closing?.active;
  const closed = remembered(layout, [...(closing?.tabs ?? [])].sort((a, b) => Number(shown(a)) - Number(shown(b))));
  return { panes, focus, closed };
}

/** Sets panes' shares of the width (see `Pane.size`); anything but a
 * positive number is left out. */
export function resizePanes(layout: Layout, sizes: Readonly<Record<string, number>>): Layout {
  const panes = layout.panes.map((p) => {
    const size = sizes[p.id];
    return size !== undefined && Number.isFinite(size) && size > 0 ? { ...p, size } : p;
  });
  return { ...layout, panes };
}

export function togglePin(layout: Layout, paneId: string, tabId: string): Layout {
  return withPane(layout, paneId, (p) => {
    const tabs = p.tabs.map((t) => (t.id === tabId ? { ...t, pinned: !t.pinned } : t));
    return { ...p, tabs: pinnedFirst(tabs) };
  });
}

/** The next or previous tab in the focused pane. */
export function cycleTab(layout: Layout, step: 1 | -1): Layout {
  const pane = focusedPane(layout);
  const index = pane.tabs.findIndex((t) => t.id === pane.active);
  const next = pane.tabs[(index + step + pane.tabs.length) % pane.tabs.length]!;
  return selectTab(layout, pane.id, next.id);
}

/** Moves a tab to `index` within its pane. */
export function moveTab(layout: Layout, paneId: string, tabId: string, index: number): Layout {
  return withPane(layout, paneId, (p) => {
    const tab = p.tabs.find((t) => t.id === tabId);
    if (!tab) return p;
    const rest = p.tabs.filter((t) => t.id !== tabId);
    const at = Math.max(0, Math.min(index, rest.length));
    return { ...p, tabs: [...rest.slice(0, at), tab, ...rest.slice(at)] };
  });
}

/** Every note path open in some tab. */
export function openPaths(layout: Layout): string[] {
  return layout.panes.flatMap((p) => p.tabs.map((t) => t.place.path)).filter((p): p is string => Boolean(p));
}
