// Where a carried card may land, and the order that makes of the pages. Pure,
// table-tested.

import type { NoteMeta, TagSchema, TagView } from "../../../../lib/vault/types";
import { applyView, spans } from "../../model";
import { MAX_ORDER } from "../table/manual-order";
import { withPending } from "./model";
import type { ViewSource } from "../types";

/** Whether cards can be put in an order by hand: the view has no sort, and it (or its source) can keep one. */
export function canPlace(view: TagView, { schema, add, reorder }: Pick<ViewSource, "schema" | "add" | "reorder">, notes: readonly NoteMeta[]): boolean {
  if ((view.sort?.length ?? 0) > 0) return false;
  if (reorder) return true;
  const saved = schema?.views.some((v) => v.name === view.name) === true;
  return saved && !add && !spans(view) && notes.length <= MAX_ORDER && notes.every((n) => n.id);
}

/** `pool` with `moved` (in their order) put before `before`, else after `after`. Null when that changes nothing, or neither is there. */
export function placed(pool: readonly string[], moved: readonly string[], { before, after }: { before: string | null; after: string | null }): string[] | null {
  const going = new Set(moved);
  const rest = pool.filter((id) => !going.has(id));
  let at = before === null ? -1 : rest.indexOf(before);
  if (at < 0) at = after === null ? -1 : rest.indexOf(after) + 1;
  if (at < 0 || (at === 0 && before === null)) return null;
  const next = [...rest.slice(0, at), ...moved, ...rest.slice(at)];
  return next.length === pool.length && next.every((id, i) => id === pool[i]) ? null : next;
}

/** The pages in `order` (by path), those it does not name after them as they were. */
export function inOrder(notes: readonly NoteMeta[], order: readonly string[]): NoteMeta[] {
  const rank = new Map(order.map((path, i) => [path, i]));
  const at = (n: NoteMeta) => rank.get(n.path) ?? order.length;
  return [...notes].sort((a, b) => at(a) - at(b));
}

/** Where the view itself puts `note` among `others` once `key` holds `value`; null when its filters would hide it. */
export function placeBySort(others: readonly NoteMeta[], note: NoteMeta, key: string, value: string | null, view: TagView, schema: TagSchema | null): number | null {
  const [moved] = withPending([note], new Map([[note.path, { key, value }]]));
  const at = applyView([...others, moved!], view, schema).findIndex((n) => n.path === note.path);
  return at < 0 ? null : at;
}
