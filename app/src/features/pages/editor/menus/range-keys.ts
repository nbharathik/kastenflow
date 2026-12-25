// Keys that act on several blocks at once: with a range selected, or text
// running over more than one block. With one block they do what they always did.

import { NodeSelection, TextSelection, type Command } from "@milkdown/kit/prose/state";

import { blocksOfSelection, BlockRangeSelection, type BlocksAt } from "./block-range";
import { isTitle } from "../blocks/titles";
import { currentBlock, editSelectedBlock } from "./block-nav";
import { duplicateBlock } from "./block-ops";
import type { BlockKind } from "./catalog";
import { tableDepth } from "./places";
import { betweenLists } from "./join-lists";
import { deleteBlocks, duplicateBlocks, groupIntoToggle } from "./range-ops";
import { turnInto } from "./transform";
import { turnBlocksInto } from "./turn-blocks";

/** Backspace or Delete with a range of blocks selected removes them all, as it does with one block between two lists, which then meet. */
export const deleteRange: Command = (state, dispatch) => {
  const { selection } = state;
  if (selection instanceof NodeSelection && betweenLists(selection.$from, selection.$to)) return deleteBlocks({ from: selection.from, to: selection.to, count: 1 })(state, dispatch);
  if (!(selection instanceof BlockRangeSelection)) return false;
  return deleteBlocks({ from: selection.from, to: selection.to, count: selection.indexes.end - selection.indexes.start })(state, dispatch);
};

/** Esc with blocks selected puts the caret in the last one's text; after a picture, a line or a formula, which have none. */
export const leaveRange: Command = (state, dispatch, view) => {
  const { selection } = state;
  if (!(selection instanceof BlockRangeSelection) && !(selection instanceof NodeSelection)) return false;
  if (editSelectedBlock(state, dispatch, view)) return true;
  dispatch?.(state.tr.setSelection(TextSelection.near(state.doc.resolve(selection.to), 1)));
  return true;
};

/** The blocks to act on: those a selection spans, else the one around the caret. */
function target(state: Parameters<Command>[0]): BlocksAt | null {
  const spanned = blocksOfSelection(state);
  if (spanned) return spanned;
  const block = currentBlock(state);
  return block ? { from: block.pos, to: block.pos + block.node.nodeSize, count: 1 } : null;
}

/** Ctrl+D copies the selected blocks (or the block around the caret) below them. */
export const duplicateSelected: Command = (state, dispatch, view) => {
  const range = target(state);
  if (!range) return false;
  return range.count > 1 ? duplicateBlocks(range)(state, dispatch, view) : duplicateBlock(range.from)(state, dispatch, view);
};

/** Ctrl+Alt+T puts the selected blocks into one toggle: the first becomes its title. */
export const groupSelected: Command = (state, dispatch, view) => {
  const range = target(state);
  return range ? groupIntoToggle(range)(state, dispatch, view) : false;
};

/** Ctrl+Alt+digit: the kind for every block selected, or the one around the caret. */
export const turnSelected =
  (kind: BlockKind): Command =>
  (state, dispatch, view) => {
    const range = blocksOfSelection(state);
    // A table is no kind of text: with the caret in a cell nothing changes.
    if (!range && tableDepth(state.selection.$from) > 0) return true;
    // In a title it is the toggle or callout itself that changes.
    if (!range && !isTitle(state.selection.$from.parent)) return turnInto(kind)(state, dispatch, view);
    const tr = turnBlocksInto(state, range ?? target(state)!, kind);
    if (tr) dispatch?.(tr.scrollIntoView());
    return tr !== null;
  };
