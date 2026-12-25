// The caret never rests in a comment, which is not shown: it goes on in the
// direction it was travelling. Blocks picked one by one step over them too.

import type { Node, ResolvedPos } from "@milkdown/kit/prose/model";
import { NodeSelection, Selection, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";

import { BlockRangeSelection, pickedBlocks, selectBlocks } from "../menus/block-range";
import { isTalkComment } from "./model";

/** The number of the comment a place is in, or null. */
function commentAt($pos: ResolvedPos): number | null {
  return $pos.depth > 0 && isTalkComment($pos.node(1)) ? $pos.index(0) : null;
}

/** The nearest block of the page from `index` on in one direction that is no comment, or null. */
function nextShown(doc: Node, index: number, dir: -1 | 1): number | null {
  for (let i = index + dir; i >= 0 && i < doc.childCount; i += dir) if (!isTalkComment(doc.child(i))) return i;
  return null;
}

/** Where a caret in comment `index` goes. */
function outOf(doc: Node, index: number, forward: boolean, whole: boolean): Selection | null {
  const $start = doc.resolve(0);
  for (const dir of forward ? ([1, -1] as const) : ([-1, 1] as const)) {
    for (let at = nextShown(doc, index, dir); at !== null; at = nextShown(doc, at, dir)) {
      const pos = $start.posAtIndex(at, 0);
      const node = doc.child(at);
      if (whole && NodeSelection.isSelectable(node)) return NodeSelection.create(doc, pos);
      const found = Selection.findFrom(doc.resolve(dir > 0 ? pos : pos + node.nodeSize), dir);
      if (found && commentAt(found.$from) === null) return found;
    }
  }
  return null;
}

/** A range of blocks whose moving end came to a comment goes on past it, growing or shrinking. */
function pastComment(old: EditorState, state: EditorState, selection: BlockRangeSelection): Selection | null {
  const { doc } = state;
  const was = old.doc === doc ? pickedBlocks(old.selection) : null;
  if (!was || selection.$from.depth > 0) return null;
  const forward = selection.head > selection.anchor;
  const grows = selection.to - selection.from > was.to - was.from;
  let { start, end } = selection.indexes;
  const edge = () => doc.child(forward ? end - 1 : start);
  if (!isTalkComment(edge())) return null;
  while (end > start && isTalkComment(edge())) {
    if (grows && (forward ? end >= doc.childCount : start <= 0)) return old.selection;
    const step = forward === grows ? 1 : -1;
    if (forward) end += step;
    else start += step;
  }
  if (end <= start) return old.selection;
  const { $from } = selection;
  return selectBlocks(doc, $from.posAtIndex(start, 0), $from.posAtIndex(end, 0), forward);
}

/** The selection to put in place of one that is in a comment, or null when it is where it can be. */
export function shownSelection(trs: readonly Transaction[], old: EditorState, state: EditorState): Selection | null {
  const { selection, doc } = state;
  if (selection instanceof BlockRangeSelection) return pastComment(old, state, selection);
  const before = trs.reduce((pos, tr) => tr.mapping.map(pos), old.selection.head);
  if (selection instanceof NodeSelection) {
    const $in = doc.resolve(selection.from);
    const index = $in.depth > 0 ? commentAt($in) : isTalkComment(selection.node) ? $in.index() : null;
    return index === null ? null : outOf(doc, index, selection.from >= before, $in.depth === 0);
  }
  const at = commentAt(selection.$head);
  if (at === null) return null;
  const away = outOf(doc, at, selection.head >= before, false);
  if (!away || selection.empty || commentAt(selection.$anchor) !== null) return away;
  return away.$head.parent.inlineContent ? TextSelection.between(selection.$anchor, away.$head) : away;
}
