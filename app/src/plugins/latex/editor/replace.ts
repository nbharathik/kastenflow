// The text of the open file replaced from outside (a merge, the file on disk
// chosen, a file that changed while its tab was hidden): only the part that
// differs changes, so the caret, the folds and the scroll place stay where
// they are. It is not a step of undo: Ctrl+Z takes back what the person typed,
// never what somebody else wrote.

import { Transaction } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";

import { reviewOf, undo, withoutAnswer } from "../inline/review";

/** The one stretch in which `after` differs from `before`. */
export function changedPart(before: string, after: string): { from: number; to: number; insert: string } | null {
  if (before === after) return null;
  const most = Math.min(before.length, after.length);
  let start = 0;
  while (start < most && before[start] === after[start]) start++;
  let end = 0;
  while (end < most - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) };
}

export function replaceWith(view: EditorView, text: string): void {
  const change = changedPart(withoutAnswer(view.state), text);
  if (!change) return;
  const review = reviewOf(view.state);
  if (review) {
    // An answer waits to be kept: it is in the editor and not in the file. Where the change is beside it, it goes on waiting.
    const grown = review.to - review.from - review.before.length;
    if (change.from > review.from + review.before.length) {
      change.from += grown;
      change.to += grown;
    } else if (change.to >= review.from) undo(view);
  }
  view.dispatch({ changes: change, annotations: Transaction.addToHistory.of(false) });
}
