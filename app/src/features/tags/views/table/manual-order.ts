// Putting a table's rows in order by hand: when it is possible, and the list
// of note ids a move produces (kept in the view as `order`, which the table
// reads only while the view has no sort). Pure, table-tested.

import type { NoteMeta, TagView } from "../../../../lib/vault/types";

/** The most ids the core keeps for one view. */
export const MAX_ORDER = 5000;

interface Where {
  /** Rows come group by group. */
  grouped: boolean;
  /** Rows are a tree of sub-items (dragging a row nests it instead). */
  subItems: boolean;
  /** The table is a project's saved table, not one tag's. */
  custom: boolean;
}

/** Whether rows of this table can be dragged or moved with Alt+↑/↓. */
export function canOrder(view: TagView, where: Where): boolean {
  return view.type === "table" && (view.sort?.length ?? 0) === 0 && !where.grouped && !where.subItems && !where.custom;
}

/** `scope` with the pages in `moving` gathered, in their order, before or after `over`; null when nothing moves. */
export function gatheredAt(scope: readonly NoteMeta[], moving: ReadonlySet<string>, over: string, after: boolean): NoteMeta[] | null {
  if (moving.has(over)) return null;
  const rest = scope.filter((n) => !moving.has(n.path));
  const target = rest.findIndex((n) => n.path === over);
  return target < 0 ? null : gathered(scope, moving, rest, after ? target + 1 : target);
}

/** `scope` with the pages in `moving` gathered and one place further up (-1) or down (1); null at the end of the list. */
export function movedBy(scope: readonly NoteMeta[], moving: ReadonlySet<string>, by: -1 | 1): NoteMeta[] | null {
  const rest = scope.filter((n) => !moving.has(n.path));
  const edge = by < 0 ? scope.findIndex((n) => moving.has(n.path)) : scope.findLastIndex((n) => moving.has(n.path));
  if (edge < 0) return null;
  const before = scope.slice(0, edge).filter((n) => !moving.has(n.path)).length;
  return gathered(scope, moving, rest, Math.max(0, Math.min(rest.length, before + by)));
}

function gathered(scope: readonly NoteMeta[], moving: ReadonlySet<string>, rest: readonly NoteMeta[], at: number): NoteMeta[] | null {
  const next = [...rest.slice(0, at), ...scope.filter((n) => moving.has(n.path)), ...rest.slice(at)];
  return next.every((n, i) => n === scope[i]) ? null : next;
}

/**
 * The ids of the whole pool once the rows shown (`scope`) stand as in `next`:
 * rows a filter hides keep their places, since the shown rows only trade the
 * places they held. Null when a row has no id to keep, or the list would be
 * longer than the core takes. Rows without an id are left out (they follow the
 * others, by title).
 */
export function idsAfter(pool: readonly NoteMeta[], scope: readonly NoteMeta[], next: readonly NoteMeta[]): string[] | null {
  if (scope.some((n) => !n.id)) return null;
  const inScope = new Set(scope.map((n) => n.id!));
  const queue = next.map((n) => n.id!);
  const out: string[] = [];
  let used = 0;
  for (const n of pool) {
    if (!n.id) continue;
    if (inScope.has(n.id)) out.push(queue[used++]!);
    else out.push(n.id);
  }
  // A shown row the pool lacks goes last.
  while (used < queue.length) out.push(queue[used++]!);
  return out.length > MAX_ORDER ? null : out;
}
