// The views the sidebar can list, in one registry. A view that arrives later
// (Diagrams, Graph, Browser) needs one line here: an id, a label, an icon, a
// group and, while its view is not there yet, an `available` that says no.
//
// The sidebar shows the pinned views (the person's choice: "All views",
// "Customize sidebar" and Settings change it) and keeps a view that is not
// pinned in sight while it is the one open or something waits in it.
// Everything else is one click away in "All views".

import { useBrowserPrefs } from "../features/browser/prefs";
import { usePublish } from "../features/publish/request";
import { useReview } from "../features/review/store";
import type { Place, ViewId } from "../features/workspace/store";
import { sidebarRows, viewById } from "../plugins/contributions";
import type { IconName } from "../ui/Icon";

/** A view's id. The Browser's row, which opens a tab of its own, is named here too. */
export type NavId = ViewId | "browser";

export type NavGroup = "capture" | "think" | "organise" | "tools";

export const NAV_GROUPS: readonly { id: NavGroup; label: string }[] = [
  { id: "capture", label: "Capture" },
  { id: "think", label: "Think" },
  { id: "organise", label: "Organise" },
  { id: "tools", label: "Tools" },
];

export interface NavItem {
  id: NavId;
  label: string;
  icon: IconName;
  group: NavGroup;
  /** Other words "All views" finds it by, in lower case: names it had before. */
  words?: string;
  /** Whether the view is there to open; absent means it is. */
  available?: () => boolean;
}

/** Every view the sidebar can list, grouped as "All views" shows them. */
export const NAV: readonly NavItem[] = [
  { id: "inbox", label: "Inbox", icon: "inbox", group: "capture" },
  { id: "journal", label: "Journal", icon: "journal", group: "capture" },
  { id: "boards", label: "Whiteboards", icon: "board", group: "think" },
  { id: "slides", label: "Slides", icon: "present", group: "think" },
  { id: "graph", label: "Graph", icon: "graph", group: "think" },
  { id: "projects", label: "Projects", icon: "project", group: "organise" },
  { id: "library", label: "All notes", icon: "library", group: "organise", words: "card library" },
  { id: "tags", label: "Tags", icon: "tag", group: "organise", words: "tag database" },
  { id: "collections", label: "Collections", icon: "filter", group: "organise" },
  { id: "tasks", label: "Tasks", icon: "tasks", group: "organise" },
  { id: "calendar", label: "Calendar", icon: "calendar", group: "organise" },
  { id: "reviews", label: "Reviews", icon: "calendar-check", group: "organise" },
  { id: "highlights", label: "Highlights", icon: "highlight", group: "organise" },
  { id: "references", label: "References", icon: "book", group: "organise" },
  { id: "skills", label: "Skills", icon: "wand", group: "tools" },
  { id: "chat", label: "Chat", icon: "chat", group: "tools" },
  { id: "automations", label: "Automations", icon: "zap", group: "tools" },
  { id: "agents", label: "Agents", icon: "agent", group: "tools" },
  // Only once the browser is turned on in Settings.
  { id: "browser", label: "Browser", icon: "globe", group: "tools", available: () => useBrowserPrefs.getState().enabled },
  // Only once something is on the web.
  { id: "published", label: "Published", icon: "globe", group: "tools", available: () => (usePublish.getState().published?.items.length ?? 0) > 0 },
  { id: "import", label: "Import", icon: "import", group: "tools" },
  { id: "history", label: "History", icon: "history", group: "tools" },
  { id: "trash", label: "Trash", icon: "trash", group: "tools" },
  // Opened by its key and from the palette, and not listed: the sidebar has a Search of its own at its top.
  { id: "search", label: "Search", icon: "search", group: "tools", available: () => false },
  // Only while agent proposals wait.
  { id: "review", label: "Review", icon: "review", group: "tools", available: () => useReview.getState().proposals.length > 0 },
];

/** The tab a view's row opens: the Browser's row opens a browser tab, at its start page. */
export const placeOfNav = (id: string): Place => (id === "browser" ? { view: "web" } : { view: id as ViewId });

/** Whether the focused tab shows the view of a row. The Captures database is
 * one of Tags, so that row shows it open. */
export function showsNav(open: Place, id: string): boolean {
  return open.view === (id === "browser" ? "web" : id);
}

/** The views a person can open, as the sidebar lists them: those that are there, then the rows plugins add. */
export function availableNav(): NavItem[] {
  const list: NavItem[] = [...NAV];
  // A plugin's row sits right after the row it names (so Diagrams stays between Whiteboards and Slides), else at the end.
  for (const { after, ...row } of sidebarRows()) {
    const at = after ? list.findIndex((item) => item.id === after) : -1;
    list.splice(at < 0 ? list.length : at + 1, 0, row);
  }
  return list.filter((item) => item.available?.() ?? true);
}

/** A view's entry, whether or not it is there to open: for its title. */
export function findNav(id: ViewId): NavItem | undefined {
  const own = NAV.find((n) => n.id === id);
  if (own || !id.startsWith("plugin:")) return own;
  const row = sidebarRows().find((r) => r.id === id);
  if (row) return row;
  const view = viewById(id);
  return view ? { id: view.id, label: view.title, icon: view.icon, group: "tools" } : undefined;
}

/** The ids pinned until the person chooses, in their order. */
export const defaultPinned = (): NavId[] => ["inbox", "journal", "tasks", "calendar", "slides"];

/** The pinned ids for a saved list: the usual ones when none was saved,
 * else what was saved, less ids no view has (a view that went away) and repeats. */
export function pinnedIds(saved: readonly string[] | null): NavId[] {
  if (saved === null) return defaultPinned();
  const known = new Set<string>(NAV.map((n) => n.id));
  // A plugin's row is kept even while its plugin is not loaded (the sidebar only lists what is there); "diagrams" was a view of the app's own before it became a plugin's.
  const renamed = saved.map((id) => (id === "diagrams" ? "plugin:diagrams" : id));
  return [...new Set(renamed)].filter((id): id is NavId => known.has(id) || id.startsWith("plugin:"));
}

/** What shows in the sidebar's views list: the pinned views in their
 * order, then the others that must stay in sight, the view open and the views
 * with a count, in the registry's order. Views that are not there yet never show. */
export function sidebarNav(pinned: readonly string[], keep: { open?: string; counted?: ReadonlySet<string> }, items: readonly NavItem[] = availableNav()): NavItem[] {
  const byId = new Map(items.map((item) => [item.id as string, item]));
  const list = pinned.map((id) => byId.get(id)).filter((item): item is NavItem => item !== undefined);
  const have = new Set(list.map((item) => item.id as string));
  const stays = items.filter((item) => !have.has(item.id) && (item.id === keep.open || keep.counted?.has(item.id)));
  return [...list, ...stays];
}

/** `items` by group, each group in the registry's order, keeping those whose label or other words have `query` in them (any case); empty groups left out. */
export function groupedNav(items: readonly NavItem[], query = ""): { id: NavGroup; label: string; items: NavItem[] }[] {
  const text = query.trim().toLowerCase();
  return NAV_GROUPS.map((group) => ({ ...group, items: items.filter((i) => i.group === group.id && (!text || i.label.toLowerCase().includes(text) || i.words?.includes(text))) })).filter((group) => group.items.length > 0);
}

/** The one of `items` that Enter opens for what was typed: the first whose name begins with it, else one with a word that does, else any that has it. */
export function bestNav(items: readonly NavItem[], query: string): NavItem | undefined {
  const text = query.trim().toLowerCase();
  const name = (item: NavItem) => item.label.toLowerCase();
  return items.find((i) => name(i).startsWith(text)) ?? items.find((i) => name(i).includes(` ${text}`)) ?? items.find((i) => name(i).includes(text) || i.words?.includes(text));
}

/** The pinned list with `id` added at its end, or unchanged when it is there. */
export const pin = (pinned: readonly string[], id: string): string[] => (pinned.includes(id) ? [...pinned] : [...pinned, id]);

/** The pinned list with `id` before the one that is at `at` now, taken from its old place if it was pinned: for a view dragged there. */
export function placeNav(pinned: readonly string[], id: string, at: number): string[] {
  const was = pinned.indexOf(id);
  const list = pinned.filter((p) => p !== id);
  list.splice(was >= 0 && was < at ? at - 1 : at, 0, id);
  return list;
}

/** The pinned list without `id`. */
export const unpin = (pinned: readonly string[], id: string): string[] => pinned.filter((p) => p !== id);

/** The pinned list with `id` moved one place up (-1) or down (1); unchanged at an end. */
export function moveNav(pinned: readonly string[], id: string, step: -1 | 1): string[] {
  const list = [...pinned];
  const at = list.indexOf(id);
  const to = at + step;
  if (at < 0 || to < 0 || to >= list.length) return list;
  [list[at], list[to]] = [list[to]!, list[at]!];
  return list;
}
