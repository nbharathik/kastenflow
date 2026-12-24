// A formula, a page link or a picture in a line is picked as the arrow keys
// pass it. Enter then opens a formula to edit it, and letters go after what is
// picked: they never take its place.

import { NodeSelection, Plugin, PluginKey, TextSelection, type Command } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

/** Sent to the drawing of a formula to open its field. */
export const EDIT_FORMULA = "kasten-edit-formula";

export const openFormula: Command = (state, _dispatch, view) => {
  const { selection } = state;
  if (!view || !(selection instanceof NodeSelection) || selection.node.type.name !== "math_inline") return false;
  view.nodeDOM(selection.from)?.dispatchEvent(new Event(EDIT_FORMULA));
  return true;
};

/** Left or Right beside a formula picks it: the way to it from the keyboard. */
export const pickFormula =
  (dir: -1 | 1): Command =>
  (state, dispatch) => {
    const { selection } = state;
    if (!(selection instanceof TextSelection) || !selection.empty) return false;
    const { $from } = selection;
    const node = $from.textOffset > 0 ? null : dir < 0 ? $from.nodeBefore : $from.nodeAfter;
    if (node?.type.name !== "math_inline") return false;
    dispatch?.(state.tr.setSelection(NodeSelection.create(state.doc, dir < 0 ? $from.pos - node.nodeSize : $from.pos)));
    return true;
  };

export const typeAfterPicked = $prose(
  () =>
    new Plugin({
      key: new PluginKey("KASTEN_TYPE_AFTER_PICKED"),
      props: {
        handleTextInput(view, _from, _to, text) {
          const { selection, tr } = view.state;
          if (!(selection instanceof NodeSelection) || !selection.node.isInline) return false;
          tr.insertText(text, selection.to);
          view.dispatch(tr.setSelection(TextSelection.create(tr.doc, selection.to + text.length)).scrollIntoView());
          return true;
        },
      },
    }),
);
