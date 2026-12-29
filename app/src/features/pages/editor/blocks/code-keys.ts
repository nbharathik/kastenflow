// Keys inside a block of code that are the page's, not the code's. The code is
// an editor of its own, so the page's keys do not reach it.

import { completionStatus, currentCompletions } from "@codemirror/autocomplete";
import { Prec } from "@codemirror/state";
import { EditorView as CodeEditor, keymap } from "@codemirror/view";
import { NodeSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { selectPageFrom } from "../menus/select-page";
import { composing } from "../ui/ime";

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

/** Ctrl+A with all of the code selected, or none there, goes on to the whole page. */
const pickPage = (page: () => EditorView | null) => (code: CodeEditor) => {
  const view = page();
  const { selection, doc } = code.state;
  if (!view || selection.main.from > 0 || selection.main.to < doc.length) return false;
  selectPageFrom(view);
  return true;
};

/** Right after a letter the code looks for words to offer, and Esc would only call that off, with nothing to be seen:
 * the next keys would then go to a block that seemed picked. A list that does show is still closed first. */
const looksForWords = ({ state }: CodeEditor) => completionStatus(state) !== null && currentCompletions(state).length === 0;

export const codeKeys = (page: () => EditorView | null) => [
  // Before the keys of the list of words, which no key binding comes ahead of.
  Prec.highest(CodeEditor.domEventHandlers({ keydown: (event, code) => event.key === "Escape" && !composing(event) && looksForWords(code) && pickBlock(page)(code) })),
  keymap.of([
    { key: "Escape", run: pickBlock(page) },
    { key: "Mod-a", run: pickPage(page) },
  ]),
  // The room the page keeps above and below the caret, in code as in text.
  CodeEditor.scrollMargins.of(() => ({ top: 48, bottom: 96 })),
];
