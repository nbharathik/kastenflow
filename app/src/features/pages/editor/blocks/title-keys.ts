// Keys in the title of a toggle or callout. Enter goes on in the body, taking
// the words after the caret along; Backspace at the start gives the title back
// as text; Delete at its end brings up the first line of the body.

import type { Node } from "@milkdown/kit/prose/model";
import { TextSelection, type Command, type EditorState, type Transaction } from "@milkdown/kit/prose/state";

import { foldAt } from "./folds";
import { isTitle } from "./titles";

interface AtTitle {
  title: Node;
  block: Node;
  /** Where the toggle or callout starts, and where its body does. */
  pos: number;
  body: number;
  offset: number;
}

function inTitle(state: EditorState): AtTitle | null {
  const { $from, empty } = state.selection;
  if (!empty || !isTitle($from.parent)) return null;
  return { title: $from.parent, block: $from.node(-1), pos: $from.before(-1), body: $from.after(), offset: $from.parentOffset };
}

const caretAt = (tr: Transaction, pos: number) => tr.setSelection(TextSelection.create(tr.doc, pos)).scrollIntoView();
const isEmptyLine = (node: Node | null | undefined) => node?.type.name === "paragraph" && node.content.size === 0;

export const enterInTitle: Command = (state, dispatch, view) => {
  const at = inTitle(state);
  if (!at) return false;
  if (!dispatch) return true;
  const { title, block, body, offset } = at;
  const fold = view && foldAt(at.pos, view);
  if (fold && !fold.isOpen) fold.flip();
  const rest = title.content.cut(offset);
  const tr = state.tr;
  // An empty first line is already the line to write on.
  if (rest.size === 0 && isEmptyLine(block.maybeChild(1))) dispatch(caretAt(tr, body + 1));
  else {
    tr.insert(body, state.schema.nodes.paragraph!.create(null, rest));
    if (rest.size > 0) tr.delete(state.selection.from, body - 1);
    dispatch(caretAt(tr, tr.mapping.map(body, -1) + 1));
  }
  return true;
};

/** Backspace at the very start. A toggle becomes its text, the body following it; a callout keeps its body and
 * takes the title in as its first line. */
export const backspaceInTitle: Command = (state, dispatch) => {
  const at = inTitle(state);
  if (!at || at.offset > 0) return false;
  const { title, block, pos, body } = at;
  const line = state.schema.nodes.paragraph!.create(null, title.content);
  if (block.type.name === "callout") {
    // An empty title goes; the caret goes on at the start of the body.
    const tr = title.content.size > 0 ? state.tr.replaceWith(pos + 1, body, line) : state.tr.delete(pos + 1, body);
    dispatch?.(tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 2))).scrollIntoView());
    return true;
  }
  const blocks = [line];
  block.forEach((child, _offset, index) => {
    if (index > 0 && !(block.childCount === 2 && isEmptyLine(child))) blocks.push(child);
  });
  if (!state.doc.resolve(pos).parent.canReplaceWith(state.doc.resolve(pos).index(), state.doc.resolve(pos).index() + 1, line.type)) return true;
  const tr = state.tr.replaceWith(pos, pos + block.nodeSize, blocks);
  dispatch?.(caretAt(tr, pos + 1));
  return true;
};

/** Delete at the end of the title. What is folded away stays as it is. */
export const deleteInTitle: Command = (state, dispatch, view) => {
  const at = inTitle(state);
  if (!at || at.offset < at.title.content.size) return false;
  const first = at.block.maybeChild(1);
  if ((view && foldAt(at.pos, view)?.isOpen === false) || first?.type.name !== "paragraph" || !dispatch) return true;
  const tr = state.tr;
  const end = at.body + first.nodeSize;
  if (at.block.childCount > 2) tr.delete(at.body, end);
  else tr.replaceWith(at.body, end, state.schema.nodes.paragraph!.create());
  const place = state.selection.from;
  tr.insert(place, first.content);
  dispatch(caretAt(tr, place));
  return true;
};
