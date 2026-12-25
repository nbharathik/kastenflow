// A link picked from the menu comes with a space, to go on writing. Whoever
// types that space out of habit gets no second one, and a comma or a full
// stop goes right after the link, where it belongs.

import { Plugin, PluginKey, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

/** Whether the space before the caret came with the link, and nothing was done since. */
const key = new PluginKey<boolean>("KASTEN_LINK_SPACE");

/** What stands right after a word, never after a space. */
const CLOSING = /^[.,;:!?)\]}’'…]$/;

/** Says that `tr` ends with a space nobody typed. */
export const withLinkSpace = (tr: Transaction): Transaction => tr.setMeta(key, true);

const spare = (state: EditorState): boolean => key.getState(state) === true && state.selection.empty;

export const linkSpace = $prose(
  () =>
    new Plugin<boolean>({
      key,
      state: {
        init: () => false,
        // The page made for a new link renames it behind the caret: that is not typing.
        apply: (tr, was, before, after) => tr.getMeta(key) === true || (was && !tr.selectionSet && (!tr.docChanged || besideCaret(before, after, tr))),
      },
      props: {
        handleTextInput(view, from, to, text) {
          if (from !== to || !spare(view.state)) return false;
          if (text === " ") {
            // Only the first one is spare.
            view.dispatch(view.state.tr.setSelection(view.state.selection));
            return true;
          }
          if (!CLOSING.test(text)) return false;
          view.dispatch(view.state.tr.insertText(text, from - 1, to));
          return true;
        },
      },
    }),
);

/** Whether a change left the caret after the same space. */
function besideCaret(before: EditorState, after: EditorState, tr: Transaction): boolean {
  const { head } = after.selection;
  return tr.mapping.map(before.selection.head, -1) === head && tr.mapping.map(before.selection.head, 1) === head && after.doc.textBetween(Math.max(0, head - 1), head) === " ";
}
