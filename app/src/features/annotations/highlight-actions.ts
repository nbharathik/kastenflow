// Makes a page kept from the web answer "Highlight the selected words" (the
// palette's command, highlight-registry.ts), the selection bar's colours
// (toolbar-items.ts) and the keys in its text (mark-events.ts): the words
// selected in its editor are highlighted in the colour asked for, or the one
// last used in the reader or here. The colour keys also work while the focus
// is beside the text and words are still selected in it.

import { useEffect, useRef, type RefObject } from "react";

import { freeKey, inFocusedPane, modalOpen } from "../../lib/keys";
import { keepColor, lastColor } from "../sources/last-color";
import { leaveCommentPop } from "./comment-pop";
import { colorOfKey } from "./highlight-keys";
import { registerHighlighter } from "./highlight-registry";
import { undoMark } from "./page-marks";
import type { SelectionEditor } from "./use-selected-words";
import { MOST_HIGHLIGHT, type HighlightsModel } from "./use-text-highlights";

/** Parts with keys of their own. */
const OWN_KEYS = '[role="dialog"], [role="menu"], .kasten-popup, .ProseMirror';

/** Makes the page highlightable by the palette and the selection bar while `enabled`. */
export function useHighlighter(model: HighlightsModel, editor: RefObject<SelectionEditor | null>, page: RefObject<HTMLElement | null>, enabled: boolean): void {
  // The page stays registered as its highlights change.
  const latest = useRef(model);
  latest.current = model;
  useEffect(() => {
    const dom = page.current;
    if (!enabled || !dom) return;
    const words = () => editor.current?.selectedWords(MOST_HIGHLIGHT)?.words ?? null;
    // The bar's items show only on a page like this (annotations.css).
    dom.dataset.captured = "";
    const forget = registerHighlighter({
      dom,
      get path() {
        return latest.current.path;
      },
      highlight: async () => {
        const found = words();
        return found ? latest.current.add(found, lastColor()) : false;
      },
      words,
      add: (found, color, comment) => latest.current.add(found, color, comment),
      open: (id, at) => latest.current.open(id, at),
      atCaret: () => latest.current.atCaret(),
      undo: undoMark,
    });
    const onKey = (event: KeyboardEvent) => {
      const color = freeKey(event) ? colorOfKey(event) : null;
      if (!color || event.repeat || modalOpen() || !inFocusedPane(dom) || (event.target as Element | null)?.closest?.(OWN_KEYS)) return;
      const found = words();
      if (!found) return;
      event.preventDefault();
      keepColor(color);
      void latest.current.add(found, color);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      // The page is hidden or closed: what is being written on it is saved.
      leaveCommentPop();
      delete dom.dataset.captured;
      forget();
    };
  }, [editor, page, enabled]);
}
