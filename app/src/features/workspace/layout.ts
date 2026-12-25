// What the window shows: up to three panes side by side, each with its own
// tabs, every tab at a place with the steps that led there. The types and the
// small lookups that opening and closing (`tabs.ts`), going back and forward
// (`history.ts`) and dragging (`tab-moves.ts`) share. Pure.

export type CoreViewId = "home" | "page" | "inbox" | "journal" | "calendar" | "library" | "tasks" | "trash" | "boards" | "slides" | "tags" | "highlights" | "chat" | "history" | "review" | "import" | "graph" | "overview" | "web" | "collections" | "projects" | "references" | "reviews" | "published" | "skills" | "agents" | "automations" | "search";

/** A view is one of the app's own, or one a plugin adds (`plugin:` and its name). */
export type ViewId = CoreViewId | `plugin:${string}`;

export interface Place {
  view: ViewId;
  /** The open note, for `page`; the open collection's file, for `collections`. */
  path?: string;
  /** The address a browser tab shows, for `web`; none is its start page. */
  url?: string;
  /** What `search` looks for. A search typed anew is still the same place: no step, no other tab. */
  query?: string;
}

/** A step in a tab's history: a place, and the tab it was shown in when that is not the tab whose history it is (a page
 * opened in a new tab, a split or the pane to the right was reached from another tab). */
export interface Step extends Place {
  tab?: string;
}

export interface Tab {
  id: string;
  place: Place;
  /** Where Back goes, the nearest last. */
  back: Step[];
  /** Where Forward goes, the nearest first. */
  forward: Step[];
  /** The tab shown before this one was picked by hand: where Back goes once the steps above are used up. */
  from?: Step;
  pinned: boolean;
}

export interface Pane {
  id: string;
  tabs: Tab[];
  active: string;
  /** Its share of the width against the other panes; unset is 1. */
  size?: number;
}

/** A closed tab: the place it showed, and what brings it back as it was (a layout an older version saved has the place alone). */
export interface ClosedTab extends Place, Partial<Pick<Tab, "id" | "back" | "forward" | "pinned">> {}

export interface Layout {
  panes: Pane[];
  /** The pane keys and commands act on. */
  focus: string;
  /** Recently closed tabs, newest last, for Ctrl+Shift+T. */
  closed: ClosedTab[];
}

export const MAX_PANES = 3;
export const HOME: Place = { view: "home" };

let seq = 0;
export const nextId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(++seq).toString(36)}`;

export const samePlace = (a: Place, b: Place) => a.view === b.view && a.path === b.path && a.url === b.url;

export function focusedPane(layout: Layout): Pane {
  return layout.panes.find((p) => p.id === layout.focus) ?? layout.panes[0]!;
}

export function activeTab(pane: Pane): Tab {
  return pane.tabs.find((t) => t.id === pane.active) ?? pane.tabs[0]!;
}

/** The focused pane's active tab. */
export function currentTab(layout: Layout): Tab {
  return activeTab(focusedPane(layout));
}

/** The pane that holds a tab, if it is open. */
export const paneWith = (layout: Layout, tabId: string): Pane | undefined => layout.panes.find((p) => p.tabs.some((t) => t.id === tabId));

export function withPane(layout: Layout, paneId: string, change: (pane: Pane) => Pane): Layout {
  return { ...layout, panes: layout.panes.map((p) => (p.id === paneId ? change(p) : p)) };
}

export function withTab(pane: Pane, tabId: string, change: (tab: Tab) => Tab): Pane {
  return { ...pane, tabs: pane.tabs.map((t) => (t.id === tabId ? change(t) : t)) };
}

/** The layout with every open tab changed. */
export function withTabs(layout: Layout, change: (tab: Tab) => Tab): Layout {
  return { ...layout, panes: layout.panes.map((p) => ({ ...p, tabs: p.tabs.map(change) })) };
}
