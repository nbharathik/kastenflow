// The tabs last open in each project, so that the project can be opened as it
// was left. Kept on this computer, for each vault: where the tabs were and
// the ids of their pages, no titles and no text.
//
// A tab that went away is let go of only when the project is still open some
// minutes later: closing a project's tabs one after the other leaves them all.

import { isPagePath } from "../../../../lib/vault/note-name";
import { useBoards } from "../../../boards/store";
import { useDiagrams } from "../../../diagrams/store";
import { useDecks } from "../../../slides/store";
import { useWorkspace } from "../../../workspace/store";
import type { SetTab } from "../../../workspace/tab-sets";
import { samePlace, type Layout, type Place, type ViewId } from "../../../workspace/tabs";
import { noteAt } from "../../../workspace/tree";
import { resolveTab, restoreSet } from "../../../workspace/workspaces";
import { folderOf } from "./item";

const KEY = "kasten.left-tabs";
const MOST_TABS = 12;
const MOST_PROJECTS = 60;
const MOST_VAULTS = 8;
/** How long a tab that went away is still one of those left open. */
export const LET_GO_MS = 3 * 60_000;

interface LeftTab {
  view: ViewId;
  path: string;
  id?: string;
}
interface Left {
  at: number;
  tabs: LeftTab[];
}
type Projects = Record<string, Left>;

function read(): Record<string, Projects> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, Projects>) : {};
  } catch {
    return {};
  }
}

const isTab = (tab: unknown): tab is LeftTab => {
  const t = tab as Partial<LeftTab> | null;
  return typeof t === "object" && t !== null && typeof t.view === "string" && typeof t.path === "string";
};

const newestOf = <T extends { at: number }>(all: [string, T][], most: number) => Object.fromEntries(all.sort((a, b) => b[1].at - a[1].at).slice(0, most));
const lastAt = (projects: Projects) => Math.max(0, ...Object.values(projects).map((left) => left.at));

function write(vault: string, folder: string, tabs: LeftTab[], at: number): void {
  const all = read();
  const mine = newestOf(Object.entries({ ...all[vault], [folder]: { at, tabs } }), MOST_PROJECTS);
  const vaults = Object.entries({ ...all, [vault]: mine })
    .map(([name, projects]) => [name, { at: lastAt(projects), projects }] as [string, { at: number; projects: Projects }])
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MOST_VAULTS);
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(vaults.map(([name, { projects }]) => [name, projects]))));
  } catch {
    // The projects then open on their own pages.
  }
}

/** The tabs of each project in `layout`, by the tab they are in. */
export function tabsByProject(layout: Layout): Map<string, Map<string, Place>> {
  const out = new Map<string, Map<string, Place>>();
  for (const pane of layout.panes) {
    for (const { id, place } of pane.tabs) {
      const folder = place.path ? folderOf(place.path) : null;
      if (!folder) continue;
      const tabs = out.get(folder) ?? new Map<string, Place>();
      out.set(folder, tabs.set(id, place));
    }
  }
  return out;
}

const vaultNow = () => useWorkspace.getState().client?.label ?? null;

/** Starts to remember; called once the window is at rest. Gives back how to stop. */
export function rememberTabs(): () => void {
  let vault: string | null = null;
  /** What each project had open, by tab, with those that went away a moment ago. */
  let kept = new Map<string, Map<string, Place>>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const written = new Map<string, string>();

  const save = (folder: string) => {
    if (vault === null) return;
    const { notes } = useWorkspace.getState();
    const tabs: LeftTab[] = [];
    for (const { view, path } of kept.get(folder)?.values() ?? []) {
      if (!path || tabs.some((t) => t.view === view && t.path === path)) continue;
      const id = isPagePath(path) ? noteAt(notes, path)?.id : null;
      tabs.push({ view, path, ...(id ? { id } : {}) });
    }
    const last = tabs.slice(-MOST_TABS);
    const text = JSON.stringify(last);
    if (last.length === 0 || written.get(folder) === text) return;
    written.set(folder, text);
    write(vault, folder, last, Date.now());
  };
  const letGo = (folder: string) => {
    timers.delete(folder);
    const open = tabsByProject(useWorkspace.getState().layout).get(folder);
    if (!open) return;
    kept.set(folder, new Map(open));
    save(folder);
  };
  const look = (layout: Layout) => {
    if (vaultNow() !== vault) {
      vault = vaultNow();
      kept = new Map();
      written.clear();
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
    }
    if (vault === null) return;
    const now = tabsByProject(layout);
    for (const [folder, open] of now) {
      // What was open there the last time goes on for a moment too: a look at one page does not forget the rest.
      const mine = kept.get(folder) ?? new Map<string, Place>(tabsLeft(folder).map(({ place }, i) => [`left ${i}`, place]));
      kept.set(folder, mine);
      for (const [tab, place] of open) mine.set(tab, place);
      save(folder);
    }
    for (const [folder, mine] of kept) {
      const open = now.get(folder);
      if (timers.has(folder) || [...mine.keys()].every((tab) => open?.has(tab))) continue;
      timers.set(folder, setTimeout(() => letGo(folder), LET_GO_MS));
    }
  };
  look(useWorkspace.getState().layout);
  const stop = useWorkspace.subscribe((now, before) => {
    if (now.layout !== before.layout || now.client !== before.client) look(now.layout);
  });
  return () => {
    stop();
    for (const timer of timers.values()) clearTimeout(timer);
  };
}

/** The tabs last open in the project; none when it was never open here. */
export function tabsLeft(folder: string): SetTab[] {
  const vault = vaultNow();
  const tabs: unknown = vault === null ? null : read()[vault]?.[folder]?.tabs;
  if (!Array.isArray(tabs)) return [];
  return tabs.filter(isTab).slice(0, MOST_TABS).map(({ view, path, id }) => ({ place: { view, path }, pinned: false, ...(typeof id === "string" ? { id } : {}) }));
}

/** Whether what a tab showed is still in the vault. A list that was not read yet has nothing to say against it. */
function isThere(tab: SetTab): boolean {
  const { path = "" } = tab.place;
  if (isPagePath(path)) return !resolveTab(tab, useWorkspace.getState().notes).missing;
  if (path.endsWith(".canvas")) return !useBoards.getState().loaded || useBoards.getState().list.some((b) => b.path === path);
  if (path.endsWith(".drawio")) return !useDiagrams.getState().loaded || useDiagrams.getState().list.some((d) => d.path === path);
  return !useDecks.getState().loaded || useDecks.getState().list.some((d) => d.path === path);
}

const count = (n: number) => `${n} ${n === 1 ? "tab" : "tabs"}`;

/** Opens the project's tabs as they were left, beside what is open. False when there are none to bring back. */
export function openAsLeft(project: { folder: string; title: string }): boolean {
  const { toast, layout } = useWorkspace.getState();
  const left = tabsLeft(project.folder);
  const there = left.filter(isThere);
  const gone = left.length - there.length;
  if (there.length === 0) {
    toast(gone > 0 ? `What was open in “${project.title}” is no longer there` : `Nothing of “${project.title}” was open here yet`);
    return false;
  }
  const open = layout.panes.flatMap((p) => p.tabs);
  const fresh = there.filter((tab) => !open.some((t) => samePlace(t.place, tab.place))).length;
  restoreSet({ name: project.title, tabs: there });
  if (gone > 0) toast(`Opened “${project.title}” as you left it. ${count(gone)} ${gone === 1 ? "is" : "are"} no longer there`);
  else if (fresh === 0) toast(`What you had open in “${project.title}” is still open`);
  return true;
}
