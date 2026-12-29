// Where a block goes that is moved on from the first or last place in what
// holds it, as Alt+Shift+Up and Down do: out of a toggle, a callout, a quote or
// columns to just before or after them, and out of a nested list to the level of
// the item it is in. Beside its own list an item would still be in that list in
// the file, so it goes past the block next to the list.

import type { Node } from "@milkdown/kit/prose/model";

import { isTitle } from "../blocks/titles";
import { isList } from "./units";

/** Past the block beside `pos`; empty lines are not in the file, so they are no block to go past. */
function pastNext(doc: Node, pos: number, dir: -1 | 1): number | null {
  for (let at = pos; ; ) {
    const $at = doc.resolve(at);
    const next = dir < 0 ? $at.nodeBefore : $at.nodeAfter;
    if (!next || isTitle(next)) return null;
    at += dir * next.nodeSize;
    if (next.type.name !== "paragraph" || next.content.size > 0) return at;
  }
}

/** The place between blocks for a block at `from`, the first or last of its siblings; null at the page's own edge. */
export function placeOutside(doc: Node, from: number, dir: -1 | 1): number | null {
  const $from = doc.resolve(from);
  for (let depth = $from.depth; depth > 0; depth--) {
    const holder = $from.node(depth);
    const out = dir < 0 ? $from.before(depth) : $from.after(depth);
    if (holder.type.name === "column") continue;
    if (!isList(holder)) return out;
    if ($from.node(depth - 1).type.name === "list_item") continue;
    const past = pastNext(doc, out, dir);
    if (past !== null) return past;
  }
  return null;
}
