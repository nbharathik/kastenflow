// The comments that go with a block: a `say` or `show` before it, and a `look`
// after a heading. They are never seen, so whatever moves, copies or removes
// the block takes them along, or they would count for the block that comes
// to stand there.

import { Fragment, type Node } from "@milkdown/kit/prose/model";
import type { Transaction } from "@milkdown/kit/prose/state";

import { isNameLine } from "../blocks/block-name";
import { isBlankLine, isLook, isSide, isTalkComment } from "./model";

export interface Riders {
  /** The range with its comments. */
  from: number;
  to: number;
  before: Fragment;
  after: Fragment;
}

/** The range from `from` to `to`, blocks of one parent, with the comments that belong to them. */
export function ridersOf(doc: Node, from: number, to: number): Riders {
  const none = { from, to, before: Fragment.empty, after: Fragment.empty };
  const $from = doc.resolve(from);
  if ($from.depth > 0 || from === to) return none;
  const start = $from.index();
  const end = doc.resolve(to).index();
  let first = start;
  // An empty line is not in the file, so a comment above one counts for the words below it.
  for (let i = start - 1; i >= 0; i--) {
    const node = doc.child(i);
    if (isSide(node)) first = i;
    else if (!isBlankLine(node) || isBlankLine(doc.child(start))) break;
  }
  let last = end;
  if (doc.child(end - 1).type.name === "heading") while (last < doc.childCount && isLook(doc.child(last))) last++;
  if (first === start && last === end) return none;
  const wide = { from: $from.posAtIndex(first, 0), to: $from.posAtIndex(last, 0) };
  return { ...wide, before: doc.slice(wide.from, from).content, after: doc.slice(to, wide.to).content };
}

/** A place between blocks that does not part a comment from its block: above a `say`, below a `look`. */
export function besideRiders(doc: Node, pos: number): number {
  const $pos = doc.resolve(pos);
  if ($pos.depth > 0) return pos;
  let index = $pos.index();
  const above = index > 0 ? doc.child(index - 1) : null;
  if (!above || above.type.name === "heading") while (index < doc.childCount && isLook(doc.child(index))) index++;
  if (index === $pos.index()) {
    for (let i = index - 1; i >= 0 && (isSide(doc.child(i)) || isBlankLine(doc.child(i))); i--) if (isSide(doc.child(i))) index = i;
  }
  return $pos.posAtIndex(index, 0);
}

/** Takes the comments out of `tr`, whose steps so far took out only the blocks between them. */
export function takeRiders(tr: Transaction, riders: Riders, from: number, to: number): void {
  if (riders.after.size > 0) tr.delete(tr.mapping.map(to, 1), tr.mapping.map(riders.to, -1));
  if (riders.before.size > 0) tr.delete(tr.mapping.map(riders.from, 1), tr.mapping.map(from, -1));
}

/** Puts them round the blocks that stand from `from` to `to` now; returns how far that moved the blocks. Inside another
 * block the comments would mean nothing, and show, so there they go. */
export function putRiders(tr: Transaction, riders: Riders, from: number, to: number): number {
  if (tr.doc.resolve(from).depth > 0) return 0;
  if (riders.after.size > 0) tr.insert(to, riders.after);
  if (riders.before.size > 0) tr.insert(from, riders.before);
  return riders.before.size;
}

/** The place past the next block above (-1) or below (1) the blocks from `from` to `to` and their comments; null when there is none. */
export function pastNext(doc: Node, from: number, to: number, dir: -1 | 1): number | null {
  const own = ridersOf(doc, from, to);
  const $edge = doc.resolve(dir < 0 ? own.from : own.to);
  const parent = $edge.parent;
  const top = $edge.depth === 0;
  let index = dir < 0 ? $edge.index() - 1 : $edge.index();
  // Nor is the name of a block, on a line of its own under it, a block to stop at.
  while (index >= 0 && index < parent.childCount && ((top && isTalkComment(parent.child(index))) || isNameLine(parent.child(index)))) index += dir;
  if (index < 0 || index >= parent.childCount) return null;
  const pos = $edge.posAtIndex(index);
  const next = ridersOf(doc, pos, pos + parent.child(index).nodeSize);
  if (dir < 0) return next.from;
  const under = doc.resolve(next.to).nodeAfter;
  return isNameLine(under) ? next.to + under!.nodeSize : next.to;
}
