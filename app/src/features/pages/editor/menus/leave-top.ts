// Up on the first line of the page goes to its title, as Down in the title
// comes back into the text.

import { TextSelection, type Command, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { isTalkComment } from "../talk/model";

function onFirstLine(state: EditorState): boolean {
  const { selection } = state;
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  for (let depth = selection.$from.depth - 1; depth > 0; depth--) if (selection.$from.index(depth) > 0) return false;
  // A talk's comments above it are not seen.
  for (let i = selection.$from.index(0) - 1; i >= 0; i--) if (!isTalkComment(state.doc.child(i))) return false;
  return true;
}

/** Puts the caret at the end of the title. False when there is none to write in. */
export function goToTitle(view: EditorView): boolean {
  const title = view.dom.closest(".kasten-page")?.querySelector<HTMLTextAreaElement>("textarea.kasten-page-title");
  if (!title || title.readOnly || title.disabled) return false;
  title.focus();
  title.setSelectionRange(title.value.length, title.value.length);
  return true;
}

/** Up on the first line. False when there is a line above. */
export const upToTitle: Command = (state, _dispatch, view) => view !== undefined && onFirstLine(state) && view.endOfTextblock("up") && goToTitle(view);
