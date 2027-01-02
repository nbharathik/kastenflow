// What the sidebar's tree remembers in this window: which rows are open, how
// far a long list was opened out, the row being renamed and the filter typed.
// Only the person opens a row, in the tree itself: opening a page never does.
// The open rows are kept across restarts; the rest lasts while the window does.

import { create } from "zustand";

import { keyOfPath } from "../../features/workspace/project-order";
import { FIRST_ROWS, MORE_ROWS } from "../../features/workspace/sidebar-rows";

const KEY = "kasten.expanded";

function load(): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return new Set(Array.isArray(saved) ? saved.filter((key): key is string => typeof key === "string") : []);
  } catch {
    return new Set();
  }
}

interface TreeState {
  /** Rows a person opened: note paths, and `folder:<path>` for folders. */
  expanded: ReadonlySet<string>;
  /** How many rows a list shows, by the list's key; the usual number without one. */
  limits: ReadonlyMap<string, number>;
  /** Sections whose archived projects are unfolded. */
  archived: ReadonlySet<string>;
  /** Projects that were pages when the window opened, by their keys. Their rows stay where they were until it opens again:
   * the row one works in does not jump away as the first page is put inside it. */
  stays: ReadonlySet<string>;
  /** The row whose title is being typed. */
  renaming: string | null;
  /** A page just made, whose row is to come into view as soon as it is there, and until when. */
  arriving: { path: string; until: number } | null;
  /** The filter's text; null while its field is not open. */
  filter: string | null;
}

const FRESH: Omit<TreeState, "expanded"> = { limits: new Map(), archived: new Set(), stays: new Set(), renaming: null, arriving: null, filter: null };

export const useTreeState = create<TreeState>()(() => ({ expanded: load(), ...FRESH }));

const get = useTreeState.getState;

const without = (set: ReadonlySet<string>, key: string) => new Set([...set].filter((k) => k !== key));

function keep(expanded: ReadonlySet<string>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...expanded]));
  } catch {
    // Only a convenience.
  }
}

/** Opens or closes a row. */
export function setOpen(key: string, open: boolean): void {
  const { expanded } = get();
  const next = open ? new Set(expanded).add(key) : without(expanded, key);
  useTreeState.setState({ expanded: next });
  keep(next);
}

/** Keeps a row open under its new path after its page was renamed or moved, and where it is as the page becomes a project. */
export function followRow(from: string, to: string): void {
  const { expanded, stays } = get();
  const [was, now] = [keyOfPath(from), keyOfPath(to)];
  const project = now !== to;
  if (stays.has(was) || (was === from && project)) useTreeState.setState({ stays: project ? without(stays, was).add(now) : without(stays, was) });
  if (!expanded.has(from)) return;
  const next = without(expanded, from).add(to);
  useTreeState.setState({ expanded: next });
  keep(next);
}

export const limitOf = (limits: TreeState["limits"], key: string): number => limits.get(key) ?? FIRST_ROWS;

/** Shows the next rows of a list. */
export function showMore(key: string): void {
  const { limits } = get();
  useTreeState.setState({ limits: new Map(limits).set(key, limitOf(limits, key) + MORE_ROWS) });
}

/** Unfolds or folds a section's archived projects. */
export function setArchivedOpen(section: string, open: boolean): void {
  const { archived } = get();
  if (archived.has(section) !== open) useTreeState.setState({ archived: open ? new Set(archived).add(section) : without(archived, section) });
}

export const rename = (row: string | null): void => useTreeState.setState({ renaming: row });

/** A row that is not listed by then (its section is turned off, or a filter is typed) no longer comes: later it would only take the keys away. */
const ARRIVES_MS = 3000;

/** Brings the row of the page at `path` into view, if it is listed soon. */
export const showRow = (path: string | null): void => useTreeState.setState({ arriving: path === null ? null : { path, until: performance.now() + ARRIVES_MS } });

/** Opens the filter's field, or closes it (null). */
export const setFilter = (filter: string | null): void => useTreeState.setState({ filter });

/** Forgets what lasts only while the window does (tests). */
export const forgetTree = (): void => useTreeState.setState({ expanded: new Set(), ...FRESH });
