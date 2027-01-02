// How many of its entries a view shows: a number its file keeps, one for the
// view on its own (`limit`, all when absent) and one for a page it stands in
// (`page_limit`), where there is less room. It counts in each group or column,
// and in a timeline the rows of each lane, in which pages stand side by side.
// "Show more" under the view brings the next ones without a change to the file
// (EntriesFoot.tsx).

import { createContext, useCallback, useContext, useMemo, useState } from "react";

import type { NoteMeta, TagView, TagViewKind } from "../../../lib/vault/types";
import { usePlaceState } from "../../workspace/place-state";

/** The numbers to choose from; besides them, all. */
export const LIMITS = [5, 10, 15, 25, 50, 100] as const;
/** What a view in a page shows until another number is chosen. */
export const IN_PAGE = 15;
/** "Show more" brings as many again, and no fewer than these. */
const MORE = 25;

/** A calendar and a chart draw all there is. */
export const hasLimit = (type: TagViewKind): boolean => type !== "calendar" && type !== "chart";

/** How many entries the view shows; null for all. */
export function limitOf(view: TagView, inPage: boolean): number | null {
  const kept = inPage ? (view.page_limit ?? IN_PAGE) : (view.limit ?? "all");
  return kept === "all" ? null : kept;
}

/** The view with another number; what it shows anyway is left out of the file. */
export function withLimit(view: TagView, inPage: boolean, limit: number | null): TagView {
  const next = { ...view };
  const key = inPage ? "page_limit" : "limit";
  if (limit === (inPage ? IN_PAGE : null)) delete next[key];
  else next[key] = limit ?? "all";
  return next;
}

const NONE: readonly string[] = [];
/** So many pages stay in sight besides at most; the one that came first goes first. */
const MOST_KEPT = 25;
const withKept = (was: readonly string[], paths: readonly string[]): readonly string[] => [...new Set([...was, ...paths])].slice(-MOST_KEPT);

/** The pages made or put here just now: they stay in sight although they stand beyond the number shown. */
export interface Kept {
  paths: readonly string[];
  keep(paths: readonly string[]): void;
}

/** Given by what stands around a view, which makes pages for it as well. */
export const KeptContext = createContext<Kept>({ paths: NONE, keep: () => {} });

/** They are kept until another view is shown, one of another `name`. A view of all its pages keeps none, and is not drawn again for it. */
export function useKept(name: string, view: TagView, inPage: boolean): Kept {
  const limited = hasLimit(view.type) && limitOf(view, inPage) !== null;
  const [held, setHeld] = useState<{ name: string; paths: readonly string[] }>({ name, paths: NONE });
  const keep = useCallback((paths: readonly string[]) => limited && setHeld((was) => ({ name, paths: withKept(was.name === name ? was.paths : NONE, paths) })), [name, limited]);
  const paths = held.name === name ? held.paths : NONE;
  return useMemo(() => ({ paths, keep }), [paths, keep]);
}

export interface Entries {
  /** How many of each group are shown now; Infinity for all. */
  most: number;
  /** The pages shown wherever they stand. */
  kept: readonly string[];
  /** More than the view asks for are shown. */
  grown: boolean;
  more(): void;
  /** Back to the view's own number. */
  fewer(): void;
  /** Keeps pages in sight that were in sight; called while drawing (`useStay`). */
  hold(paths: readonly string[]): void;
}

export function useEntries(tag: string, view: TagView, inPage: boolean): Entries {
  const limit = hasLimit(view.type) ? limitOf(view, inPage) : null;
  // Another view, and another number chosen for it, start from there.
  const of = `${view.name} ${limit}`;
  const [asked, setAsked] = usePlaceState(`entries ${tag.toLowerCase()} ${view.name}`, { of, more: 0 });
  const extra = asked.of === of ? asked.more : 0;
  const more = useCallback(() => limit !== null && setAsked({ of, more: extra + Math.max(MORE, limit + extra) }), [of, limit, extra, setAsked]);
  const { paths } = useContext(KeptContext);
  const [held, hold] = useState({ of, paths: NONE });
  const stays = held.of === of ? held.paths : NONE;
  const fewer = useCallback(() => {
    setAsked({ of, more: 0 });
    hold({ of, paths: NONE });
  }, [of, setAsked]);
  const most = limit === null ? Infinity : limit + extra;
  return useMemo(
    () => ({
      most,
      kept: stays.length === 0 ? paths : [...paths, ...stays],
      grown: extra > 0,
      more,
      fewer,
      hold: (more) => hold({ of, paths: withKept(stays, more) }),
    }),
    [most, paths, stays, extra, more, fewer, of],
  );
}

const sameProps = (a: NoteMeta, b: NoteMeta) => a === b || (a.parent === b.parent && JSON.stringify(a.props) === JSON.stringify(b.props));

/** A page in sight that was itself changed stays there, wherever its new values put it: a row does not go from under somebody's hands because a cell was filled in, nor a card because it was let go in a long column. `all` are the view's pages, `shown` those drawn: the same list while nothing changed. */
export function useStay({ most, hold }: Entries, all: readonly NoteMeta[], shown: readonly NoteMeta[]): void {
  const [seen, setSeen] = useState({ most, shown });
  if (most === Infinity || (seen.shown === shown && seen.most === most)) return;
  setSeen({ most, shown });
  if (seen.most !== most) return;
  const still = new Set(shown.map((n) => n.path));
  const gone = new Map(seen.shown.flatMap((n) => (still.has(n.path) ? [] : [[n.path, n] as const])));
  const changed = gone.size === 0 ? [] : all.filter((n) => gone.has(n.path) && !sameProps(n, gone.get(n.path)!));
  if (changed.length > 0) hold(changed.map((n) => n.path));
}

/** The first `most` of a list, and those of `kept` after them. */
export function firstOf<T>(items: readonly T[], { most, kept }: Pick<Entries, "most" | "kept">, pathOf: (item: T) => string): readonly T[] {
  return items.length <= most ? items : items.filter((item, i) => i < most || kept.includes(pathOf(item)));
}

/** How many entries a group has, and how many of them are not shown. */
export interface Count {
  total: number;
  left: number;
}

/** Both, over all that are open: what is folded away is not asked for. */
export function countOf(counts: Iterable<Count>): Count {
  const all = { total: 0, left: 0 };
  for (const { total, left } of counts) {
    all.total += total;
    all.left += left;
  }
  return all;
}

export interface Cut<M> {
  rows: readonly NoteMeta[];
  meta: readonly M[] | null;
  /** By group; empty while all are shown. */
  counts: ReadonlyMap<string | null, Count>;
}

const ALL: Cut<never>["counts"] = new Map();

/** A table's rows cut to the first of each group. What is open under a row counts as part of it, comes with it and goes with it. */
export function cutRows<M extends { depth: number }>(rows: readonly NoteMeta[], meta: readonly M[] | null, groupsOf: (() => readonly (string | null)[]) | null, { most, kept }: Pick<Entries, "most" | "kept">): Cut<M> {
  if (most === Infinity) return { rows, meta, counts: ALL };
  const groups = groupsOf?.();
  const counts = new Map<string | null, Count>();
  const stay: number[] = [];
  for (let at = 0; at < rows.length; ) {
    let end = at + 1;
    while (meta && end < rows.length && meta[end]!.depth > 0) end++;
    const group = groups?.[at] ?? null;
    const count = counts.get(group) ?? { total: 0, left: 0 };
    counts.set(group, count);
    count.total++;
    let shown = count.total <= most;
    for (let i = at; !shown && i < end; i++) shown = kept.includes(rows[i]!.path);
    if (shown) for (let i = at; i < end; i++) stay.push(i);
    else count.left++;
    at = end;
  }
  if (stay.length === rows.length) return { rows, meta, counts };
  return { rows: stay.map((i) => rows[i]!), meta: meta && stay.map((i) => meta[i]!), counts };
}
