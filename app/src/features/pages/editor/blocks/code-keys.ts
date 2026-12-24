// Keys inside a block of code that are the page's, not the code's. The code is
// an editor of its own, so the page's keys do not reach it.

import { keymap } from "@codemirror/view";
import type { EditorView as CodeEditor } from "@codemirror/view";
import { NodeSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

/** Esc picks the block, as in text: from there the arrows go on, and Enter goes back into the code. */
const pickBlock = (page: () => EditorView | null) => (code: CodeEditor) => {
  const view = page();
  if (!view) return false;
  let at = -1;
  view.state.doc.descendants((node, pos) => {
    if (at < 0 && node.type.name === "code_block" && view.nodeDOM(pos)?.contains(code.dom)) at = pos;
    return at < 0;
  });
  if (at < 0) return false;
  // The focus after the selection: with the caret still in the code, the page would hand it straight back.
  view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
  view.focus();
  return true;
};

export const codeKeys = (page: () => EditorView | null) => keymap.of([{ key: "Escape", run: pickBlock(page) }]);
