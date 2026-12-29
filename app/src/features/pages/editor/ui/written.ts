import type { EditorView } from "@milkdown/kit/prose/view";

import type { Rect } from "./dom";

/** What is being typed for a menu, from `from` to the caret: a menu beside it covers neither, also when the words run on to a second line. */
export function writtenRect(view: EditorView, from: number | null | undefined): Rect {
  try {
    if (from != null) {
      const start = view.coordsAtPos(from);
      const caret = view.coordsAtPos(view.state.selection.head);
      return { left: start.left, right: start.right, top: Math.min(start.top, caret.top), bottom: Math.max(start.bottom, caret.bottom) };
    }
  } catch {
    // No layout (tests) or a stale position: the editor's corner.
  }
  return view.dom.getBoundingClientRect();
}
