// What the sidebar's tree remembers in this window: which rows are open, how
// far a long list was opened out, the row being renamed and the filter typed.
// The open rows are kept across restarts; the rest lasts while the window does.

import { create } from "zustand";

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
  /** Rows a person closed although they hold the open page, which would keep them open: for as long as the window lives. */
  closed: ReadonlySet<string>;
  /** How many rows a list shows, by the list's key; the usual number without one. */
  limits: ReadonlyMap<string, number>;
  /** Sections whose archived projects are unfolded. */
  archived: ReadonlySet<string>;
  /** The row whose title is being typed. */
  renaming: string | null;
  /** A page just made, whose row is to come into view as soon as it is there, and until when. */
  arriving: { path: string; until: number } | null;
  /** The filter's text; null while its field is not open. */
  filter: string | null;
}

export const useTreeState = create<TreeState>()(() => ({ expanded: load(), closed: new Set(), limits: new Map(), archived: new Set(), renaming: null, arriving: null, filter: null }));

const get = useTreeState.getState;

const without = (set: ReadonlySet<string>, key: string) => new Set([...set].filter((k) => k !== key));

function keep(expanded: ReadonlySet<string>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...expanded]));
  } catch {
    // Only a convenience.
  }
}

type Rows = Pick<TreeState, "expanded" | "closed">;

/** Whether a row is open: by the person's choice, or because it holds the open page (`auto`), unless they closed it since. */
export const isOpen = ({ expanded, closed }: Rows, key: string, auto: boolean): boolean => (expanded.has(key) || auto) && !closed.has(key);

/** Opens or closes a row. */
export function setOpen(key: string, open: boolean): void {
  const { expanded, closed } = get();
  const next = open ? new Set(expanded).add(key) : without(expanded, key);
  useTreeState.setState({ expanded: next, closed: open ? without(closed, key) : new Set(closed).add(key) });
  keep(next);
}

/** Opens the row of a page something was put in, unless the person folded it. */
export function showInside(path: string): void {
  if (!get().closed.has(path)) setOpen(path, true);
}

/** Keeps a row open under its new path after its page was renamed or moved. */
export function followOpenRow(from: string, to: string): void {
  const { expanded, closed } = get();
  const follow = (set: ReadonlySet<string>) => (set.has(from) ? without(set, from).add(to) : set);
  if (closed.has(from)) useTreeState.setState({ closed: follow(closed) });
  if (!expanded.has(from)) return;
  useTreeState.setState({ expanded: follow(expanded) });
  keep(get().expanded);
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
export const forgetTree = (): void => useTreeState.setState({ expanded: new Set(), closed: new Set(), limits: new Map(), archived: new Set(), renaming: null, arriving: null, filter: null });
