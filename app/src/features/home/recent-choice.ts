// What Home's Recent is narrowed to: kinds, projects and tags, several of
// each, only what was opened here, and the things that are left out of it.
// For each vault its own, beside the window's record, as what is pinned to
// Home (home-pins.ts); nothing in the vault says it. One kind and one project
// were among the settings before: a vault that has no choice of its own yet
// starts with those.

import { create } from "zustand";

import { usePrefs } from "../workspace/prefs";
import { names, readSaved } from "../workspace/saved";
import { openRecord } from "../workspace/vault-window";

export type ItemType = "page" | "card" | "board" | "deck" | "diagram" | "capture";

/** The kinds, in the order they are offered in. */
export const TYPES: readonly { id: ItemType; label: string }[] = [
  { id: "page", label: "Pages" },
  { id: "card", label: "Cards" },
  { id: "board", label: "Whiteboards" },
  { id: "deck", label: "Decks" },
  { id: "diagram", label: "Diagrams" },
  { id: "capture", label: "Captures" },
];

const isType = (value: unknown): value is ItemType => TYPES.some((t) => t.id === value);

/** The project choice for things that are in no project (a folder name never holds a slash). */
export const NO_PROJECT = "/";

export interface RecentChoice {
  /** None of them is every one, the same for projects and tags. */
  kinds: readonly ItemType[];
  /** Folder names, or `NO_PROJECT`. */
  projects: readonly string[];
  tags: readonly string[];
  /** Only what was opened in this window, and not what only changed. */
  mine: boolean;
  /** Paths of what is left out. */
  out: readonly string[];
}

/** Every filter off; what is left out stays so. */
export const ALL: Omit<RecentChoice, "out"> = { kinds: [], projects: [], tags: [], mine: false };
export const NO_CHOICE: RecentChoice = { ...ALL, out: [] };

const KEY = "kasten.home-recent:";

interface Held extends RecentChoice {
  /** The record it is of; undefined before the first look. */
  of: string | null | undefined;
}

export const useRecentChoice = create<Held>()(() => ({ ...NO_CHOICE, of: undefined }));

function load(of: string | null): RecentChoice {
  const saved = of === null ? null : readSaved(KEY + of);
  if (saved) return { kinds: names(saved.kinds).filter(isType), projects: names(saved.projects), tags: names(saved.tags), mine: saved.mine === true, out: names(saved.out) };
  const { homeFilter, homeProject } = usePrefs.getState();
  return { ...NO_CHOICE, kinds: isType(homeFilter) ? [homeFilter] : [], projects: homeProject === null ? [] : [homeProject] };
}

/** That of the vault that is open, read once for each. */
export function recentChoice(): RecentChoice {
  const now = openRecord();
  const held = useRecentChoice.getState();
  if (now === held.of) return held;
  useRecentChoice.setState({ ...load(now), of: now });
  return useRecentChoice.getState();
}

export function chooseRecent(patch: Partial<RecentChoice>): void {
  recentChoice();
  useRecentChoice.setState(patch);
  const { of, ...choice } = useRecentChoice.getState();
  if (!of) return;
  try {
    localStorage.setItem(KEY + of, JSON.stringify(choice));
  } catch {
    // Storage is full or off: it lasts until the window closes.
  }
}

/** `list` with `one` put in at the end, or taken out when it is there. */
export const turned = <T>(list: readonly T[], one: T): T[] => (list.includes(one) ? list.filter((was) => was !== one) : [...list, one]);

/** Follows things that moved, by path. */
export function followChoice(moves: ReadonlyMap<string, string>): void {
  const { out } = recentChoice();
  if (out.some((path) => moves.has(path))) chooseRecent({ out: [...new Set(out.map((path) => moves.get(path) ?? path))] });
}
