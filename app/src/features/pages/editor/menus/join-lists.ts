// Two lists of one kind that come to stand under each other are one list again.
// Left apart, the file would tell them apart by another mark (`*` for `-`, `2)`
// for `2.`) and so change items nobody touched. Only the list a key or a choice
// has just worked on is joined: two lists a page was written with stay two.

import { joinTextblockBackward } from "@milkdown/kit/prose/commands";
import type { Node, ResolvedPos } from "@milkdown/kit/prose/model";
import type { Command, Transaction } from "@milkdown/kit/prose/state";
import { canJoin } from "@milkdown/kit/prose/transform";

const isList = (node: Node | null | undefined): node is Node => node?.type.name === "bullet_list" || node?.type.name === "ordered_list";

/** Joins the lists that end and start at `pos`, if there are two of one kind. */
export function joinListsAt(tr: Transaction, pos: number): Transaction {
  const { nodeBefore, nodeAfter } = tr.doc.resolve(pos);
  return isList(nodeBefore) && nodeBefore.type === nodeAfter?.type && canJoin(tr.doc, pos) ? tr.join(pos) : tr;
}

/** Whether lists of one kind stand right above `$from` and right below `$to`. */
export const betweenLists = ($from: ResolvedPos, $to: ResolvedPos): boolean => isList($from.nodeBefore) && $from.nodeBefore.type === $to.nodeAfter?.type;

/** Depth of the outermost list right around `$pos`, or 0. */
function listDepth($pos: ResolvedPos): number {
  let depth = $pos.depth;
  while (depth > 0 && !isList($pos.node(depth))) depth--;
  while (depth > 2 && $pos.node(depth - 1).type.name === "list_item") depth -= 2;
  return Math.max(depth, 0);
}

/** Joins the list the caret is in with those of its kind right above and below it, where the caret's item is the one that
 * meets them: two lists that stood under each other before are left as they are. */
export function joinListAround(tr: Transaction): Transaction {
  const { $from } = tr.selection;
  const depth = listDepth($from);
  if (depth === 0) return tr;
  const [above, index, count] = [$from.before(depth), $from.index(depth), $from.node(depth).childCount];
  if (index === count - 1) joinListsAt(tr, $from.after(depth));
  return index === 0 ? joinListsAt(tr, above) : tr;
}

export const inList = ($pos: ResolvedPos): boolean => listDepth($pos) > 0;

/** Backspace at the start of the only line between two lists: its words go up, and the lists meet. */
export const backspaceBetweenLists: Command = (state, dispatch, view) => {
  const { $from, empty } = state.selection;
  if (!empty || $from.parentOffset > 0 || $from.depth < 1) return false;
  const [holder, at] = [$from.node(-1), $from.index(-1)];
  const above = at > 0 ? holder.child(at - 1) : null;
  if (!isList(above) || holder.maybeChild(at + 1)?.type !== above.type) return false;
  let made = null as Transaction | null;
  if (!joinTextblockBackward(state, (tr) => (made = tr), view) || !made) return false;
  dispatch?.(joinListAround(made));
  return true;
};
