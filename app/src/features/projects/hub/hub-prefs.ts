// What the page of all projects remembers in this window, for each vault: the
// way to look at them, and for each way its own grouping and order, the
// list's columns, the status shown and the groups that are folded. A
// convenience: the projects themselves (their pins and order included) are
// the window preferences in `workspace/prefs.ts`, and a project's status is in
// its page.

import { create } from "zustand";

import { FOLDED } from "./hub-groups";
import { isLayout, isSort, isStatusFilter, type SortId, type StatusFilter } from "./hub-model";
import type { GroupBy, Way } from "./page/way-props";

/** What the list can show beside the name and the next step. */
export type ColumnId = "progress" | "deadline" | "last" | "standing" | "tags";
export const COLUMNS: readonly { id: ColumnId; label: string; sort?: SortId }[] = [
  { id: "progress", label: "To-dos", sort: "progress" },
  { id: "deadline", label: "Deadline", sort: "deadline" },
  { id: "last", label: "Last worked on", sort: "recent" },
  { id: "standing", label: "How it stands" },
  { id: "tags", label: "Tags" },
];

export interface WayPrefs {
  group: GroupBy;
  sort: SortId;
}

export interface HubPrefs {
  way: Way;
  status: StatusFilter;
  ways: Record<Way, WayPrefs>;
  columns: ColumnId[];
  folded: string[];
  /** "Needs a look" is folded. */
  calm: boolean;
}

export const WAYS: readonly Way[] = ["list", "cards", "board", "timeline"];
const GROUPS: readonly GroupBy[] = ["status", "tag", "none"];
const isWay = (v: unknown): v is Way => WAYS.includes(v as Way);
const isGroup = (v: unknown): v is GroupBy => GROUPS.includes(v as GroupBy);
const isColumn = (v: unknown): v is ColumnId => COLUMNS.some((c) => c.id === v);

export const DEFAULT_HUB: HubPrefs = {
  way: "list",
  status: "all",
  ways: { list: { group: "status", sort: "manual" }, cards: { group: "none", sort: "manual" }, board: { group: "status", sort: "manual" }, timeline: { group: "none", sort: "manual" } },
  columns: ["progress", "deadline", "last"],
  folded: [...FOLDED],
  calm: false,
};

const KEY = "kasten.projects-hub";
const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});

/** Takes only the valid parts of what was stored. A window that knew only a gallery and a list stored `layout` and one `sort`. */
export function readSaved(raw: unknown): HubPrefs {
  const saved = record(raw);
  const ways = record(saved.ways);
  const sort = isSort(saved.sort) ? saved.sort : null;
  const of = (way: Way): WayPrefs => {
    const mine = record(ways[way]);
    const first = DEFAULT_HUB.ways[way];
    return { group: way === "board" ? "status" : isGroup(mine.group) ? mine.group : first.group, sort: isSort(mine.sort) ? mine.sort : (sort ?? first.sort) };
  };
  return {
    way: isWay(saved.way) ? saved.way : isLayout(saved.layout) && saved.layout === "gallery" ? "cards" : DEFAULT_HUB.way,
    status: isStatusFilter(saved.status) ? saved.status : DEFAULT_HUB.status,
    ways: { list: of("list"), cards: of("cards"), board: of("board"), timeline: of("timeline") },
    columns: Array.isArray(saved.columns) ? COLUMNS.map((c) => c.id).filter((id) => (saved.columns as unknown[]).includes(id) && isColumn(id)) : DEFAULT_HUB.columns,
    folded: Array.isArray(saved.folded) ? saved.folded.filter((id): id is string => typeof id === "string").slice(0, 200) : DEFAULT_HUB.folded,
    calm: saved.calm === true,
  };
}

function all(): Record<string, unknown> {
  try {
    return record(JSON.parse(localStorage.getItem(KEY) ?? "{}"));
  } catch {
    return {};
  }
}

interface HubPrefsState {
  /** The vault the choices are for, as its label names it. */
  vault: string;
  prefs: HubPrefs;
  /** Reads the choices made for this vault; the same vault again changes nothing. */
  open(vault: string): void;
  set(patch: Partial<HubPrefs>): void;
  /** Changes the grouping or the order of the way that is shown. */
  setWay(patch: Partial<WayPrefs>): void;
}

export const useHubPrefs = create<HubPrefsState>()((set, get) => ({
  vault: "",
  prefs: DEFAULT_HUB,
  open(vault) {
    if (vault === get().vault) return;
    set({ vault, prefs: readSaved(all()[vault]) });
  },
  set(patch) {
    const prefs = { ...get().prefs, ...patch };
    set({ prefs });
    try {
      // `layout` and `sort` are what an older window reads.
      const { sort } = prefs.ways[prefs.way];
      localStorage.setItem(KEY, JSON.stringify({ ...all(), [get().vault]: { ...prefs, layout: prefs.way === "list" ? "list" : "gallery", sort } }));
    } catch {
      // The choices last until the window closes.
    }
  },
  setWay(patch) {
    const { prefs } = get();
    get().set({ ways: { ...prefs.ways, [prefs.way]: { ...prefs.ways[prefs.way], ...patch } } });
  },
}));
