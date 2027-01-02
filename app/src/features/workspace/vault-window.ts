// What the window keeps for each vault: its tabs and side stack, the recent
// pages, favourites, pins, the order of the projects and the tab sets. They
// name pages and projects, and another vault has others; theme, sizes and
// the like belong to the computer (`prefs.ts`). One record for each vault,
// by its id, so a folder that is moved keeps it, in this browser's storage.
// What the person arranged goes into the vault too, for their other
// computers (`desk.ts`); what is open, and where, stays here.

import type { NoteMeta } from "../../lib/vault/types";
import { inOwnWindow } from "./own-window";
import { names, readSaved, type Saved } from "./saved";
import { readSets, type TabSet } from "./tab-sets";
import { isPagePath } from "../../lib/vault/note-name";

/** The settings that belong to a vault. They are read and changed with the others, through `usePrefs`. */
export interface VaultLists {
  /** Paths of favourite notes, in the order they were added. */
  favourites: string[];
  /** Project folders in the order the person arranged them. */
  projectOrder: string[];
  /** Project folders pinned to the top of the Projects list. */
  pinnedProjects: string[];
  /** Pages pinned to the top of their project in the sidebar. */
  pinnedPages: string[];
  /** The project Home's recent list is narrowed to; null for every one. */
  homeProject: string | null;
  /** Tabs saved together under a name, to open again. */
  tabSets: TabSet[];
}

export const NO_LISTS: VaultLists = { favourites: [], projectOrder: [], pinnedProjects: [], pinnedPages: [], homeProject: null, tabSets: [] };

/** The lists in what was saved. */
export const readLists = (saved: Saved): VaultLists => ({
  favourites: names(saved.favourites),
  projectOrder: names(saved.projectOrder),
  pinnedProjects: names(saved.pinnedProjects),
  pinnedPages: names(saved.pinnedPages),
  homeProject: typeof saved.homeProject === "string" ? saved.homeProject : null,
  tabSets: readSets(saved.tabSets),
});

/** The part of some settings that belongs to a vault. */
export const listsIn = (settings: object): Partial<VaultLists> => Object.fromEntries(Object.entries(settings).filter(([key]) => key in NO_LISTS));

const PREFIX = "kasten.window:";
/** Where the record of the vault in `folder` is. */
export const windowKey = (folder: string): string => PREFIX + folder;
const opens = new Set<() => void>();
/** Runs `run` whenever another vault's record is opened: for what keeps its part of it in memory. */
export const onVaultWindow = (run: () => void): void => void opens.add(run);

/** Where the open vault's record is. */
let open: string | null = null;

/** Whether some vault has a record of its own already. */
function anyRecord(): boolean {
  try {
    return Object.keys(localStorage).some((key) => key.startsWith(PREFIX));
  } catch {
    return false;
  }
}

/** What is kept for the open vault. */
export const kept = (): Saved | null => (open ? readSaved(open) : null);

/** Whether a vault is open to keep things for. */
export const keeps = (): boolean => open !== null;

/** Which vault's record is open, to tell one vault's things in memory from another's. */
export const openRecord = (): string | null => open;

/** Whether some vault keeps something under `name`. */
export function keptSomewhere(name: string): boolean {
  try {
    return Object.keys(localStorage).some((key) => key.startsWith(PREFIX) && readSaved(key)?.[name] !== undefined);
  } catch {
    return false;
  }
}

/** Keeps `patch` for the open vault; without one there is nothing to keep it for. */
export function keep(patch: Saved): void {
  if (!open) return;
  try {
    localStorage.setItem(open, JSON.stringify({ ...readSaved(open), ...patch }));
  } catch {
    // Storage is full or off: losing these is fine.
  }
}

/** Forgets the open vault's tabs and recent pages, never its favourites. */
export const forgetTabs = (): void => keep({ layout: null, stack: [], stackOpen: false, recent: [], openedAt: {} });

// Before each vault had its own, all of them shared one of everything. It
// stays where it was: for the vaults not opened since, and for an earlier
// version of the app.
const SETTINGS = "kasten.prefs";
/** The lists all vaults shared, which are among the settings. */
export const sharedLists = (): Partial<VaultLists> => listsIn(readSaved(SETTINGS) ?? {});

/** All that the vaults shared, or null when there was nothing. */
function shared(): Saved | null {
  const tabs = readSaved("kasten.layout");
  const recent = readSaved("kasten.recent");
  const lists = sharedLists();
  return tabs || recent || Object.keys(lists).length > 0 ? { ...tabs, recent, ...lists } : null;
}

/** Opens what is kept for the vault in `folder`, whose id is `id` (null when it has none). `kept` is null when the
 * window has that vault open already, or has nothing for it. The first vault
 * opened since each has its own takes all they shared; for a later one
 * `fresh` says to look for its part of it, once its notes are known. */
export function openVaultWindow(folder: string, id: string | null = null): { kept: Saved | null; fresh: boolean } {
  // A page's own window has no tabs to keep, and what the main window keeps is not its to change.
  if (inOwnWindow) return { kept: null, fresh: false };
  const key = windowKey(id ?? folder);
  if (open === key) return { kept: null, fresh: false };
  const another = open !== null;
  // Before, the record was kept by the folder. It stays there, for an earlier version of the app.
  const byFolder = id && !readSaved(key) ? readSaved(PREFIX + folder) : null;
  const own = readSaved(key) ?? byFolder;
  const taken = own || anyRecord() ? null : shared();
  open = key;
  if (taken ?? byFolder) keep((taken ?? byFolder)!);
  for (const run of opens) run();
  // From another vault the window begins anew.
  return { kept: own ?? taken ?? (another ? {} : null), fresh: !own && !taken };
}

/** Of the lists all vaults shared, what belongs to the vault with these notes: a page it has, a set with such a page. The
 * names of other files and of projects stay, as those that are not there are never shown. Null when there is nothing. */
export function ownShare(notes: readonly NoteMeta[]): Partial<VaultLists> | null {
  const lists = readLists(sharedLists() as Saved);
  const paths = new Set(notes.map((n) => n.path));
  const ids = new Set(notes.map((n) => n.id));
  const has = (path: string) => !isPagePath(path) || paths.has(path);
  const share = {
    ...lists,
    favourites: lists.favourites.filter(has),
    pinnedPages: lists.pinnedPages.filter(has),
    tabSets: lists.tabSets.filter(({ tabs }) => {
      const pages = tabs.filter((tab) => isPagePath(tab.place.path ?? ""));
      return pages.length === 0 || pages.some((tab) => (tab.id ? ids.has(tab.id) : paths.has(tab.place.path!)));
    }),
  };
  return Object.values(share).some((list) => Array.isArray(list) && list.length > 0) ? share : null;
}
