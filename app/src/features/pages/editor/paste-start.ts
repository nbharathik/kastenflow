// A text pasted into the title goes on in the page: above what is there, as if
// it was pasted into an empty line at the top.

import { TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import type { Clip } from "../page/title-paste";

export function pasteAtStart(view: EditorView, { text, html }: Clip): void {
  const { state } = view;
  const paragraph = state.schema.nodes.paragraph!;
  const first = state.doc.firstChild;
  const tr = state.tr;
  // An empty line is not written to the file, so it is no step to take back.
  if (first?.type !== paragraph || first.content.size > 0) tr.insert(0, paragraph.create()).setMeta("addToHistory", false);
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, 1)));
  view.focus();
  // An event of its own: every reader of a paste (Markdown, a web address, a large text) takes it like any other.
  const data: Record<string, string> = { "text/plain": text, "text/html": html };
  const clipboardData = { files: [], types: Object.keys(data).filter((type) => data[type]), getData: (type: string) => data[type] ?? "" };
  view.dom.dispatchEvent(Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData }));
}
