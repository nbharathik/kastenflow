// Keys and clicks for the highlights of a page kept from the web, heard by the
// editor before anything is typed: with words selected 1 to 5 highlight them
// and never reach the text, a click on a highlight (or Alt+Enter in one) opens
// it, and Ctrl+Z takes back a highlight when that was done last.

import { TextSelection } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { composing } from "../pages/editor/ui/ime";
import { keepColor } from "../sources/last-color";
import { colorOfKey } from "./highlight-keys";
import { highlighterAt } from "./highlight-registry";

/** Whether the selection bar with the colours stands over the words selected (or is about to: it comes a moment after them). */
function barIsOpen(view: EditorView): boolean {
  const { selection, doc } = view.state;
  if (!(selection instanceof TextSelection) || selection.empty || !view.editable || !view.hasFocus()) return false;
  // The AI panel takes the bar's place.
  if (view.dom.closest(".kasten-page-editor")?.querySelector(".kasten-ai-host")) return false;
  return doc.textBetween(selection.from, selection.to).length > 0;
}

/** Lets go of the selected words: the caret goes to their end, and the bar with it. */
export function letGo(view: EditorView): void {
  if (view.isDestroyed) return;
  const { doc, selection, tr } = view.state;
  view.dispatch(tr.setSelection(TextSelection.create(doc, selection.to)));
}

function undoKey(event: KeyboardEvent): "undo" | "redo" | null {
  if (!(event.ctrlKey || event.metaKey) || event.altKey) return null;
  const key = event.key.toLowerCase();
  if (key === "z") return event.shiftKey ? "redo" : "undo";
  return key === "y" && !event.shiftKey ? "redo" : null;
}

export function markEvents(markAt: (view: EditorView) => string | null) {
  /** The colour key that is still down: the letters a held key repeats are not typed after the highlight is made. */
  let held: string | null = null;

  const press = (view: EditorView, event: KeyboardEvent): boolean => {
    if (composing(event) || view.composing) return false;
    if (event.repeat && event.key === held) return true;
    held = null;
    const page = highlighterAt(view.dom);
    if (!page) return false;
    const way = undoKey(event);
    if (way) return page.undo(way);
    if (event.key === "Enter" && event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
      const id = markAt(view);
      if (id) page.open(id);
      return id !== null;
    }
    const color = colorOfKey(event);
    if (!color || !barIsOpen(view)) return false;
    const words = page.words();
    if (!words) return false;
    held = event.key;
    keepColor(color);
    void page.add(words, color);
    letGo(view);
    return true;
  };

  return {
    keydown(view: EditorView, event: KeyboardEvent): boolean {
      if (!press(view, event)) return false;
      event.preventDefault();
      return true;
    },
    keyup(): boolean {
      held = null;
      return false;
    },
    click(view: EditorView, event: MouseEvent): boolean {
      if (event.button !== 0 || event.detail > 1 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
      // The end of a drag that selected words is a click too.
      if (document.getSelection()?.isCollapsed === false) return false;
      const target = event.target instanceof Element ? event.target : null;
      const id = target?.closest<HTMLElement>("[data-highlight]")?.dataset.highlight;
      // A link inside a highlight is still a link.
      if (!id || target?.closest("a, [data-wiki-link], button")) return false;
      highlighterAt(view.dom)?.open(id, { x: event.clientX, y: event.clientY });
      return false;
    },
  };
}
