// Saving and forgetting tab sets, and bringing one back. Nothing already open is closed (so a page
// with edits not yet saved stays open); a tab already open is not opened
// twice; a page that was moved or renamed is found by its id; one that is
// gone is still opened and said to be missing, so the rest comes back; a
// browser tab comes back as an entry that loads its page only when it is the
// tab shown.

import { useShell } from "../../lib/store";
import type { NoteMeta } from "../../lib/vault/types";
import { usePanel, type PanelTab } from "../panel/panel-store";
import { usePrefs } from "./prefs";
import { useWorkspace } from "./store";
import { setsOfProject, withoutSet, withSet, type Arrangement, type SetLayout, type SetTab, type TabSet } from "./tab-sets";
import { focusedPane, MAX_PANES, samePlace, type Pane, type Place } from "./tabs";
import { isPagePath, withoutPageEnding } from "../../lib/vault/note-name";

export interface ResolvedTab {
  place: Place;
  pinned: boolean;
  /** The page is not among the notes (and none carries its id). */
  missing: boolean;
}

/** Where a saved tab is now: a page that has an id is found by it, whatever its path has become; one without is where it was. */
export function resolveTab(tab: SetTab, notes: readonly NoteMeta[]): ResolvedTab {
  const { place } = tab;
  if (!isPagePath(place.path ?? "")) return { place, pinned: tab.pinned, missing: false };
  const byId = tab.id ? notes.find((n) => n.id === tab.id) : undefined;
  const there = byId ?? notes.find((n) => n.path === place.path);
  return { place: there && there.path !== place.path ? { ...place, path: there.path } : place, pinned: tab.pinned, missing: !there };
}

/** The tabs of a pane, a browser tab after the others, so the first one shown is a page: a browser tab loads when it is selected. */
export function paneOrder(places: readonly Place[]): Place[] {
  return [...places.filter((p) => p.view !== "web"), ...places.filter((p) => p.view === "web")];
}

export interface Restored {
  /** Places the set held. */
  tabs: number;
  /** Pages that could not be found, as saved (their titles, else their paths). */
  missing: string[];
}

const nameOf = (tab: SetTab) => (tab.place.path ? withoutPageEnding(tab.place.path.split("/").pop()!) : tab.place.view);

function shell(layout: SetLayout, paneId: string): void {
  if (layout.sidebarOpen !== undefined) useShell.setState({ sidebarOpen: layout.sidebarOpen });
  if (layout.sidebarWidth !== undefined) usePrefs.getState().set({ sidebarWidth: layout.sidebarWidth });
  if (layout.right?.open) {
    useShell.getState().openPanel(paneId);
    if (layout.right.tab === "details" || layout.right.tab === "history" || layout.right.tab === "comments" || layout.right.tab === "project") usePanel.getState().setTab(paneId, layout.right.tab as PanelTab);
    if (layout.right.width !== undefined) usePanel.getState().setWidth(paneId, layout.right.width);
  }
}

/** The pane that holds the first of `places`: of several, the one whose tabs are most like them, as one page may be open in two panes. */
function holderOf(panes: readonly Pane[], places: readonly Place[]): Pane | undefined {
  const has = (pane: Pane, place: Place) => pane.tabs.some((tab) => samePlace(tab.place, place));
  const unlike = (pane: Pane) => places.filter((place) => !has(pane, place)).length + pane.tabs.filter((tab) => !places.some((place) => samePlace(tab.place, place))).length;
  return panes.filter((pane) => has(pane, places[0]!)).sort((a, b) => unlike(a) - unlike(b))[0];
}

/** Opens a set's tabs: in the focused pane, or, for a set saved with its layout, in the panes it had (a pane that already holds the first of a saved pane's tabs is used instead of a new one, so a set restored twice is the same window; no pane is used for two of the set's). */
export function restoreSet(set: TabSet): Restored {
  const workspace = useWorkspace.getState();
  const resolved = set.tabs.map((tab) => resolveTab(tab, workspace.notes));
  const missing = set.tabs.filter((_, i) => resolved[i]!.missing).map(nameOf);
  const pinnedIn = (indexes: readonly number[]) => indexes.filter((i) => resolved[i]!.pinned).map((i) => resolved[i]!.place);
  const all = set.tabs.map((_, i) => i);
  /** Shows the tab for `place` in the focused pane: a browser tab, or whatever was already open, never takes the pane over. */
  const show = (place: Place) => {
    const { layout } = useWorkspace.getState();
    const pane = focusedPane(layout);
    const tab = pane.tabs.find((t) => samePlace(t.place, place));
    if (tab) useWorkspace.getState().selectTab(pane.id, tab.id);
  };
  if (!set.layout) {
    const places = paneOrder(all.map((i) => resolved[i]!.place));
    workspace.openTabs(places, pinnedIn(all));
    show(places[0]!);
    return { tabs: set.tabs.length, missing };
  }
  const touched: { id: string; size: number | undefined }[] = [];
  for (const saved of set.layout.panes.slice(0, MAX_PANES)) {
    const places = paneOrder(saved.tabs.map((i) => resolved[i]!.place));
    const pinned = pinnedIn(saved.tabs);
    const layout = useWorkspace.getState().layout;
    const holder = holderOf(layout.panes.filter((pane) => !touched.some((t) => t.id === pane.id)), places);
    // The first pane of the set goes in the pane in front; a later one in its own, unless it is there already.
    if (holder) useWorkspace.getState().focusPane(holder.id);
    else if (touched.length > 0) useWorkspace.getState().splitRight(places[0]!);
    useWorkspace.getState().openTabs(places, pinned);
    const front = saved.front === undefined ? undefined : resolved[saved.front]?.place;
    show(front && front.view !== "web" ? front : places[0]!);
    touched.push({ id: useWorkspace.getState().layout.focus, size: saved.size });
  }
  const arranged = useWorkspace.getState().layout;
  // Widths only make sense when the window now holds the panes of the set and no others.
  if (arranged.panes.length === touched.length && touched.every((t) => t.size !== undefined)) {
    useWorkspace.getState().resizePanes(Object.fromEntries(touched.map((t) => [t.id, t.size!])));
  }
  shell(set.layout, touched.at(-1)?.id ?? arranged.focus);
  return { tabs: set.tabs.length, missing };
}

/** The window outside its tabs as it is now, for saving a set with its layout. */
export function currentArrangement(): Arrangement {
  const { sidebarOpen, panels } = useShell.getState();
  const focus = useWorkspace.getState().layout.focus;
  const panel = usePanel.getState();
  return {
    sidebarOpen,
    sidebarWidth: usePrefs.getState().sidebarWidth,
    right: { open: panels.includes(focus), width: panel.widths[focus] ?? panel.width, tab: panel.tabs[focus] ?? panel.tab },
  };
}

/** The sets with a change made to them, or null when it no longer fits them, as another came in between. */
type Change = (sets: readonly TabSet[]) => TabSet[] | null;

/** Says what became of a set, with an Undo: `back` takes that out of the sets again, `again` makes it once more. */
function say(text: string, back: Change, again: Change): void {
  const { getState } = usePrefs;
  const fits = (change: Change) => () => change(getState().tabSets) !== null;
  const make = (change: Change) => () => {
    const sets = change(getState().tabSets);
    if (sets) getState().set({ tabSets: sets });
    return sets;
  };
  useWorkspace.getState().toast(text, { label: "Undo", run: make(back), fits: fits(back), again: make(again), fitsAgain: fits(again) });
}

const sameName = (a: TabSet) => (b: TabSet) => a.name.toLowerCase() === b.name.toLowerCase();

/** Keeps a set. One that has its name already gives way, which is said, with Undo. */
export function saveSet(set: TabSet): void {
  const { tabSets, set: change } = usePrefs.getState();
  const old = tabSets.find(sameName(set));
  change({ tabSets: withSet(tabSets, set) });
  if (!old) return;
  const swap = (from: TabSet, to: TabSet): Change => (sets) => (sets.includes(from) ? withSet(sets, to) : null);
  say(`Replaced the tab set “${old.name}”`, swap(set, old), swap(old, set));
}

/** Forgets a set, never its pages; Undo puts it back where it was. */
export function forgetSet(set: TabSet): void {
  const { tabSets, set: change } = usePrefs.getState();
  const at = tabSets.indexOf(set);
  change({ tabSets: withoutSet(tabSets, set.name) });
  say(
    `Forgot the tab set “${set.name}”`,
    (sets) => (sets.some(sameName(set)) ? null : [...sets.slice(0, at), set, ...sets.slice(at)]),
    (sets) => (sets.includes(set) ? withoutSet(sets, set.name) : null),
  );
}

/** The sets that belong to the project in this folder, for "Resume workspace" on its card and overview. */
export function workspacesOf(project: string): TabSet[] {
  return setsOfProject(usePrefs.getState().tabSets, project);
}

/** Restores a set and says what could not be found. */
export function resumeSet(set: TabSet): Restored {
  const restored = restoreSet(set);
  if (restored.missing.length > 0) {
    const names = restored.missing.slice(0, 3).join(", ");
    const more = restored.missing.length > 3 ? ` and ${restored.missing.length - 3} more` : "";
    useWorkspace.getState().toast(`Opened “${set.name}”. Not found, so shown empty: ${names}${more}. They may have been moved to the trash`);
  }
  return restored;
}
