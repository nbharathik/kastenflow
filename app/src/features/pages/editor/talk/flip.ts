// Taking a block to the other side: from what is said to the slide, or back.
// The choice is a comment before the block, and there is none when the rule
// says the same.

import type { EditorState, Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { talkKey } from "./key";
import { canChange, commentNode, commentOf, isSaid, posOf, saidByRule, sidesBefore, type Rule } from "./model";

/** Makes the block at `index` of the page said or shown. */
function setSide(tr: Transaction, index: number, said: boolean, rule: Rule): void {
  const { doc } = tr;
  const [nearest, ...others] = sidesBefore(doc, index);
  const remove = (i: number) => {
    const pos = posOf(doc, i);
    tr.delete(tr.mapping.map(pos), tr.mapping.map(pos + doc.child(i).nodeSize, -1));
  };
  if (saidByRule(doc.child(index), rule) === said) {
    if (nearest !== undefined) [nearest, ...others].forEach(remove);
    return;
  }
  const words = said ? "say" : "show";
  const comment = commentNode(doc.type.schema, words);
  if (nearest === undefined) {
    tr.insert(posOf(doc, index), comment);
  } else if (commentOf(doc.child(nearest))!.kind !== words) {
    const pos = posOf(doc, nearest);
    tr.replaceWith(pos, pos + doc.child(nearest).nodeSize, comment);
  }
}

/** The blocks of the page the selection is in, by number. */
function picked({ doc, selection }: EditorState): number[] {
  const first = selection.$from.index(0);
  const last = selection.$to.depth === 0 && selection.to > selection.from ? selection.$to.index(0) - 1 : selection.$to.index(0);
  const found: number[] = [];
  for (let i = first; i <= last && i < doc.childCount; i++) if (canChange(doc.child(i))) found.push(i);
  return found;
}

function flip(view: EditorView, blocks: readonly number[]): boolean | null {
  const { state } = view;
  const rule = talkKey.getState(state)?.rule;
  const first = blocks[0];
  if (!rule || first === undefined || !view.editable) return null;
  const said = !isSaid(state.doc, first, rule);
  const tr = state.tr;
  // From the last on, so that the numbers of the others stay right.
  for (const index of [...blocks].reverse()) setSide(tr, index, said, rule);
  // No scrolling: the page stays where it is, and so does the caret.
  if (tr.docChanged) view.dispatch(tr);
  return said;
}

/** Takes the block that starts at `pos` to the other side; whether it is said now, or null when nothing was done. */
export const flipAt = (view: EditorView, pos: number): boolean | null => {
  const $pos = view.state.doc.resolve(pos);
  return $pos.depth === 0 && $pos.nodeAfter && canChange($pos.nodeAfter) ? flip(view, [$pos.index()]) : null;
};

/** The same for the block at the caret, or all blocks selected: they go where the first of them goes. */
export const flipPicked = (view: EditorView): boolean | null => flip(view, picked(view.state));
