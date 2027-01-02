// Writing wherever the page is clicked: below the last block, or beside any
// block, the caret goes where the click points. Below the last block it goes
// to an empty paragraph at the end, added when the page does not end in one.
// An empty paragraph is left out when the note is saved, so a click alone never
// changes the file.

import { NodeSelection, Selection, TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { sectionsKey } from "../sections/key";
import { isTalkComment } from "../talk/model";
import { isLoneLink, isSolid } from "./block-walk";

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** Blocks that begin with text of the page. */
const TEXT = new Set(["paragraph", "heading", "bullet_list", "ordered_list", "blockquote", "callout", "toggle"]);

/** Puts the caret at the start of the page's text. Where the page begins with something else, such as an embed, a picture or
 * a table, it goes on an empty line above that to `write`, as Enter in the title does; else what has no text is picked. */
export function focusStart(view: EditorView, write = false): void {
  const { doc, tr, schema } = view.state;
  let index = 0;
  let at = 0;
  // A talk's comment is not seen.
  while (index < doc.childCount - 1 && isTalkComment(doc.child(index))) at += doc.child(index++).nodeSize;
  const first = doc.child(index);
  if (write && (!TEXT.has(first.type.name) || isLoneLink(first))) {
    // An empty line is not written to the file, so it is no step to take back.
    tr.insert(at, schema.nodes.paragraph!.create()).setMeta("addToHistory", false);
    tr.setSelection(TextSelection.create(tr.doc, at + 1));
  } else tr.setSelection(isSolid(first) && NodeSelection.isSelectable(first) ? NodeSelection.create(doc, at) : Selection.near(doc.resolve(at)));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

/** Puts the caret in an empty paragraph at the end of the page, adding one
 * when the page ends in anything else. When the last section is folded there
 * is nothing to write in, so the caret goes to the last text shown. */
export function focusEnd(view: EditorView): void {
  const { state } = view;
  const { doc } = state;
  const paragraph = state.schema.nodes.paragraph!;
  const tr = state.tr;
  const folded = sectionsKey.getState(state)?.hidden.find((range) => range.to >= doc.content.size);
  if (folded) {
    const shown = Selection.findFrom(doc.resolve(folded.from), -1, true);
    if (shown) tr.setSelection(shown);
  } else {
    const last = doc.lastChild;
    if (!(last?.type === paragraph && last.content.size === 0)) tr.insert(doc.content.size, paragraph.create());
    tr.setSelection(Selection.atEnd(tr.doc));
  }
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

/** Where the last block shown ends, on screen; the editor's own bottom when it is not drawn. */
function lastBottom(view: EditorView): number {
  const { doc } = view.state;
  const last = doc.lastChild;
  const dom = last ? view.nodeDOM(doc.content.size - last.nodeSize) : null;
  const rect = dom instanceof HTMLElement ? dom.getBoundingClientRect() : null;
  return rect && rect.height > 0 ? rect.bottom : view.dom.getBoundingClientRect().bottom;
}

/** Puts the caret where a click at (`x`, `y`) points: the nearest text, with
 * `x` taken into the page's column when the click was in the margin, and the
 * end of the page when it was below the last block. */
export function focusAt(view: EditorView, x: number, y: number): void {
  const box = view.dom.getBoundingClientRect();
  if (y >= lastBottom(view)) return focusEnd(view);
  const hit = view.posAtCoords({ left: clamp(x, box.left + 1, box.right - 1), top: clamp(y, box.top + 1, box.bottom - 1) });
  if (!hit) return focusEnd(view);
  const { state } = view;
  const near = Selection.near(state.doc.resolve(hit.pos));
  // There is no caret to see before an embed on a line of its own, only after it.
  const beside = near instanceof TextSelection && near.empty && near.$from.parentOffset === 0 && isLoneLink(near.$from.parent);
  view.dispatch(state.tr.setSelection(beside ? TextSelection.create(state.doc, near.$from.end()) : near).scrollIntoView());
  view.focus();
}
