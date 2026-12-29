// Blocks as Notion sees them: the list item, quote or text block around the
// caret. Esc selects it, the arrow keys step between selected blocks, and
// Ctrl+Shift+Up/Down move it among its siblings and out of what holds them.

import { Fragment, type Node } from "@milkdown/kit/prose/model";
import { NodeSelection, TextSelection, type Command, type EditorState, type Transaction } from "@milkdown/kit/prose/state";

import { carryFolds } from "../blocks/folds";
import { isNameLine } from "../blocks/block-name";
import { isTitle } from "../blocks/titles";
import { pastNext } from "../talk/riders";
import { glideBlocks } from "./block-glide";
import { extendedBlocks, pickedBlocks } from "./block-range";
import { blockBeside, isLoneLink } from "./block-walk";
import { moveBlocksTo } from "./move-blocks";
import { tableDepth } from "./places";
import { placeOutside } from "./step-out";

export interface BlockAt {
  pos: number;
  node: Node;
}

/** The block the selection is in: a selected block, else the whole table around a
 * cell or the toggle or callout around its title, else the list item or quote
 * around the caret's text block, else that text block. */
export function currentBlock(state: EditorState): BlockAt | null {
  const { selection } = state;
  if (selection instanceof NodeSelection) return { pos: selection.from, node: selection.node };
  const { $from } = selection;
  if ($from.depth < 1) return null;
  const table = tableDepth($from);
  let depth = table || $from.depth - (isTitle($from.parent) ? 1 : 0);
  while (depth > 1) {
    const parent = $from.node(depth - 1).type.name;
    if (parent !== "list_item" && parent !== "blockquote") break;
    depth--;
  }
  return { pos: $from.before(depth), node: $from.node(depth) };
}

/** Selects the block around the caret, as Esc does in Notion. */
export const selectCurrentBlock: Command = (state, dispatch) => {
  if (state.selection instanceof NodeSelection) return false;
  const block = currentBlock(state);
  if (!block || !NodeSelection.isSelectable(block.node)) return false;
  dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, block.pos)));
  return true;
};

/** With a block or several selected, selects the one seen above (-1) or below (1) them: into a list or an open
 * toggle and out of it again, never into what is folded. */
export function stepBlockSelection(dir: -1 | 1): Command {
  return (state, dispatch, view) => {
    const picked = pickedBlocks(state.selection);
    if (!picked) return false;
    const next = blockBeside(state, view, picked, dir);
    if (next) dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, next.pos)).scrollIntoView());
    // Code takes the keys when it is picked; the arrows go on from it as from any block.
    if (next && dispatch && view && !view.isDestroyed) view.focus();
    return true;
  };
}

/** With a block or several selected, Shift and an arrow grow the selection by the block beyond it (or shrink it). */
export function extendBlockSelection(dir: -1 | 1): Command {
  return (state, dispatch) => {
    if (!pickedBlocks(state.selection)) return false;
    const next = extendedBlocks(state, dir);
    if (next) dispatch?.(state.tr.setSelection(next).scrollIntoView());
    return true;
  };
}

/** With a block or several selected, puts the caret at the end of the last one's text to edit it. */
export const editSelectedBlock: Command = (state, dispatch) => {
  const { selection } = state;
  const picked = pickedBlocks(selection);
  if (!picked) return false;
  // Beside an embed there is nothing to write.
  if (selection instanceof NodeSelection && isLoneLink(selection.node) && selection.node.firstChild!.attrs.embed === true) return false;
  const target = TextSelection.findFrom(state.doc.resolve(picked.to), -1, true);
  if (!target || target.from < picked.from) return false;
  dispatch?.(state.tr.setSelection(target));
  return true;
};

/** Puts the selection of before on the blocks from `from` to `to`, moved to where `tr` selects them. */
function keepSelection(state: EditorState, tr: Transaction, from: number, to: number): Transaction {
  const moved = tr.selection;
  if (pickedBlocks(state.selection) || !(moved instanceof NodeSelection)) return tr;
  // A line that became a list's item is one step deeper in it.
  const start = moved.from + (moved.node.nodeSize === to - from ? 0 : 1);
  const inside = (pos: number) => tr.doc.resolve(start + Math.min(Math.max(pos - from, 0), to - from));
  return tr.setSelection(TextSelection.between(inside(state.selection.from), inside(state.selection.to)));
}

/** The place past the block beside the ones from `start` to `end`, where what holds them allows them; null when there is none.
 * The names of blocks, on lines of their own between them, are no blocks to stop at. */
function placeBeside(doc: Node, from: number, count: number, dir: -1 | 1): number | null {
  const $from = doc.resolve(from);
  const { parent } = $from;
  const start = $from.index();
  let index = dir < 0 ? start - 1 : start + count;
  while (isNameLine(parent.maybeChild(index))) index += dir;
  const beside = parent.maybeChild(index);
  if (!beside || isTitle(beside)) return null;
  if (dir > 0) while (isNameLine(parent.maybeChild(index + 1))) index++;
  const all: Node[] = [];
  parent.forEach((child) => void all.push(child));
  const moved = all.splice(start, count);
  all.splice(dir < 0 ? index : index + 1 - count, 0, ...moved);
  return parent.type.validContent(Fragment.from(all)) ? $from.posAtIndex(dir < 0 ? index : index + 1) : null;
}

/** Moves the current block, or the several selected, above the one before (-1) or below the one after (1); at the
 * first or last place, out of the list, toggle or columns they are in. */
export function moveBlock(dir: -1 | 1): Command {
  return (state, dispatch, view) => {
    const block = currentBlock(state);
    const range = pickedBlocks(state.selection) ?? (block && { from: block.pos, to: block.pos + block.node.nodeSize, count: 1 });
    if (!range) return false;
    // On the page itself a talk's comments, which are not seen, are passed with their block.
    const top = state.doc.resolve(range.from).depth === 0;
    const target = top ? pastNext(state.doc, range.from, range.to, dir) : (placeBeside(state.doc, range.from, range.count, dir) ?? placeOutside(state.doc, range.from, dir));
    const tr = target === null ? null : moveBlocksTo(state, range, target);
    if (!tr || !dispatch) return true;
    // An open toggle stays open as it moves.
    if (view) carryFolds(view, range.from, range.to);
    const landed = tr.selection.from;
    const change = () => dispatch(keepSelection(state, tr, range.from, range.to).scrollIntoView());
    if (view) glideBlocks(view, range.from, target!, change, () => landed);
    else change();
    return true;
  };
}
