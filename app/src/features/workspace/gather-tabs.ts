// Open tabs as a tab set: one pane's, or the whole window's with its
// arrangement. What a set is, and reading the ones kept, is in `tab-sets.ts`,
// which every window loads. Pure.

import { isPagePath } from "../../lib/vault/note-name";
import type { NoteMeta } from "../../lib/vault/types";
import { isHomePlace } from "./home-page";
import { samePlace, type Layout, type Pane, type Place } from "./layout";
import { MAX_SET_TABS, type SetLayout, type SetPane, type SetTab, type TabSet } from "./tab-sets";

const cleanName = (name: string) => name.replace(/\s+/g, " ").trim();

/** The id of the page `place` shows, as the notes say. */
function idOf(place: Place, notes: readonly NoteMeta[]): string | undefined {
  if (!isPagePath(place.path ?? "")) return undefined;
  return notes.find((n) => n.path === place.path)?.id ?? undefined;
}

function tabOf(place: Place, pinned: boolean, notes: readonly NoteMeta[]): SetTab {
  const id = idOf(place, notes);
  return { place: { ...place }, pinned, ...(id ? { id } : {}) };
}

/** The pane's tabs as a set called `name`: Home left out, each place once. */
export function setOf(pane: Pane, name: string, notes: readonly NoteMeta[] = [], project?: string): TabSet | null {
  const tabs: SetTab[] = [];
  for (const tab of pane.tabs) {
    if (isHomePlace(notes, tab.place) || tabs.some((t) => samePlace(t.place, tab.place))) continue;
    tabs.push(tabOf(tab.place, tab.pinned, notes));
  }
  const title = cleanName(name);
  return title && tabs.length > 0 && tabs.length <= MAX_SET_TABS ? { name: title, tabs, ...(project ? { project } : {}) } : null;
}

/** What the window looks like outside its tabs, for a set saved with its layout. */
export interface Arrangement {
  sidebarOpen: boolean;
  sidebarWidth: number;
  /** The right panel of the focused pane. */
  right?: { open: boolean; width?: number; tab?: string };
}

/** Every pane's tabs, the panes' shares and the panels as a set called `name`. Home is left out, each place once (a place in two panes is one tab both panes hold); a pane with only Home is left out too. */
export function setOfWindow(layout: Layout, name: string, notes: readonly NoteMeta[], arrangement: Arrangement, project?: string): TabSet | null {
  const tabs: SetTab[] = [];
  const panes: SetPane[] = [];
  for (const pane of layout.panes) {
    const held: number[] = [];
    let front: number | undefined;
    for (const tab of pane.tabs) {
      if (isHomePlace(notes, tab.place)) continue;
      let at = tabs.findIndex((t) => samePlace(t.place, tab.place));
      if (at < 0) {
        at = tabs.length;
        tabs.push(tabOf(tab.place, tab.pinned, notes));
      } else if (tab.pinned) {
        tabs[at]!.pinned = true;
      }
      if (!held.includes(at)) held.push(at);
      if (tab.id === pane.active) front = at;
    }
    if (held.length > 0) panes.push({ tabs: held, ...(pane.size !== undefined ? { size: pane.size } : {}), ...(front !== undefined ? { front } : {}) });
  }
  const title = cleanName(name);
  if (!title || tabs.length === 0 || tabs.length > MAX_SET_TABS || panes.length === 0) return null;
  const layoutOut: SetLayout = {
    panes,
    sidebarOpen: arrangement.sidebarOpen,
    sidebarWidth: Math.round(arrangement.sidebarWidth),
    ...(arrangement.right ? { right: arrangement.right } : {}),
  };
  return { name: title, tabs, layout: layoutOut, ...(project ? { project } : {}) };
}
