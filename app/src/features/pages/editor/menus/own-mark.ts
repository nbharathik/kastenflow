// The "/" or "[[" that a menu types by itself (the "+" beside a block, "Link to
// page" in the slash menu) only holds the menu's place. When the menu closes
// without a pick it goes again, and what the person typed after it stays.

import type { EditorState, Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

/** Takes `mark` away, which stood at `from` before `trs`; null when it is gone already, or a word is being put together beside it. */
export function withoutMark(trs: readonly Transaction[], state: EditorState, from: number, mark: string): Transaction | null {
  let at = from;
  for (const tr of trs) {
    const to = tr.mapping.mapResult(at, 1);
    if (to.deleted || tr.getMeta("composition") !== undefined) return null;
    at = to.pos;
  }
  const end = at + mark.length;
  return end <= state.doc.content.size && state.doc.textBetween(at, end) === mark ? state.tr.delete(at, end) : null;
}

/** Calls `then` when the keyboard went to another part of the window (not to another window). */
export function whenLeft(view: EditorView, then: () => void): void {
  setTimeout(() => {
    if (!view.isDestroyed && document.hasFocus() && !view.hasFocus()) then();
  });
}
