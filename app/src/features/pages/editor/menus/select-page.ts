// Ctrl+A takes a little more each time: first the text of the block the caret
// is in, then, from a cell, the whole table, then every block of the page.

import type { Node } from "@milkdown/kit/prose/model";
import { AllSelection, NodeSelection, Selection, TextSelection, type Command, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { BlockRangeSelection, selectBlocks } from "./block-range";
import { keepCaret } from "./pass-blocks";
import { tableDepth } from "./places";

/** Every block of the page, picked as blocks. */
export const wholePage = (doc: Node): Selection => selectBlocks(doc, 0, doc.content.size) ?? new AllSelection(doc);

function wider({ selection, doc }: EditorState): Selection {
  const { $from, $to } = selection;
  const picked = selection instanceof BlockRangeSelection || (selection instanceof NodeSelection && !selection.node.isInline);
  if (!picked && $from.sameParent($to) && $from.parent.isTextblock && (selection.from > $from.start() || selection.to < $from.end())) {
    return TextSelection.create(doc, $from.start(), $from.end());
  }
  const table = picked ? 0 : tableDepth($from);
  return table && table === tableDepth($to) && $from.before(table) === $to.before(table) ? NodeSelection.create(doc, $from.before(table)) : wholePage(doc);
}

export const selectMore: Command = (state, dispatch) => {
  const next = wider(state);
  if (!next.eq(state.selection)) dispatch?.(keepCaret(state.tr.setSelection(next), state));
  return true;
};

/** Ctrl+A in code that is all selected goes on to the page, as in text. The keys go to the page then. */
export function selectPageFrom(view: EditorView): void {
  view.dispatch(keepCaret(view.state.tr.setSelection(wholePage(view.state.doc)), view.state));
  view.focus();
}
