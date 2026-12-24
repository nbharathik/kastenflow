// Enter and Backspace in the body of a toggle, or of a callout with a title, as
// in Notion. ProseMirror's own lift (Enter on an empty line, Backspace at the
// start of the body) would take the block apart. Here Enter on an empty last line
// leaves the block, and Backspace at the start of the body goes back to the title.

import { splitBlock } from "@milkdown/kit/prose/commands";
import type { ResolvedPos } from "@milkdown/kit/prose/model";
import { TextSelection, type Command, type EditorState } from "@milkdown/kit/prose/state";

import { titleIn } from "./titles";

/** The caret, when it is in a paragraph that is directly in the body of a block with a title. */
function inToggleBody(state: EditorState): ResolvedPos | null {
  const { $from, empty } = state.selection;
  if (!empty || $from.depth < 2 || $from.parent.type.name !== "paragraph") return null;
  return titleIn($from.node(-1)) ? $from : null;
}

/** Enter on an empty line in a toggle's body. The last line goes after the
 * toggle (a body with nothing else keeps its blank line); a line between
 * others splits as usual rather than splitting the toggle in two. */
export const enterInToggle: Command = (state, dispatch) => {
  const $from = inToggleBody(state);
  if (!$from || $from.parent.content.size > 0) return false;
  const toggle = $from.node(-1);
  if ($from.index(-1) < toggle.childCount - 1) return splitBlock(state, dispatch);
  if (dispatch) {
    const tr = state.tr;
    const after = $from.after(-1);
    if (toggle.childCount > 2) tr.delete($from.before(), $from.after());
    const at = tr.mapping.map(after);
    // An empty line already below the toggle takes the caret.
    const next = tr.doc.resolve(at).nodeAfter;
    if (!(next?.type.name === "paragraph" && next.content.size === 0)) tr.insert(at, state.schema.nodes.paragraph!.create());
    tr.setSelection(TextSelection.create(tr.doc, at + 1));
    dispatch(tr.scrollIntoView());
  }
  return true;
};

/** Backspace at the start of the body: the caret goes to the end of the
 * title, and nothing is deleted but an empty line with others after it. */
export const backspaceInToggle: Command = (state, dispatch) => {
  const $from = inToggleBody(state);
  if (!$from || $from.parentOffset > 0 || $from.index(-1) !== 1) return false;
  const tr = state.tr;
  if ($from.parent.content.size === 0 && $from.node(-1).childCount > 2) tr.delete($from.before(), $from.after());
  dispatch?.(tr.setSelection(TextSelection.create(tr.doc, $from.before() - 1)).scrollIntoView());
  return true;
};
