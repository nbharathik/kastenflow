// The chat knows where you are. While it shows a thread, selecting 3 or more
// characters in the focused page, PDF, LaTeX editor or slide text box puts an
// automatic chip on it ("Selection · “first words…” · Page title"), 250 ms
// after the selection settles. The next selection replaces it; it stays when
// the selection collapses (so a click into the message box does not lose it)
// until it is sent or dismissed. With nothing selected the chip names the
// block with the cursor instead, in a chat that follows the page; taken off,
// it stays off until the cursor goes to another block. The setting "Selected
// text" turns all of this off, or leaves it to "Add to chat".

import { useEffect } from "react";

import { takeLeftSelection } from "../focus";
import { usePanelPrefs } from "../panel-prefs";
import { useChat } from "../store";
import { chipKey, following } from "../thread";
import { blockChip, selectionChip } from "./chip";
import { blockOf, registerBuiltinSources, selectionAt, type Spot } from "./dom-sources";
import { currentSelection, MIN_SELECTION } from "./sources";

/** How long a selection must hold still before it becomes a chip. */
export const SELECTION_DELAY_MS = 250;

export function useSelectionContext(thread: string | null): void {
  const mode = usePanelPrefs((s) => s.selectedText);
  useEffect(() => {
    if (!thread || mode !== "auto") return;
    registerBuiltinSources();
    let timer: ReturnType<typeof setTimeout> | null = null;
    /** The block the last chip was about, and the chip when it was the block's own. */
    let block: Element | null = null;
    let shown: string | null = null;

    /** Makes the chip for where the cursor is, or was (`left`). */
    const read = (left?: Spot) => {
      timer = null;
      const found = left ? selectionAt(left) : currentSelection();
      const at = blockOf(left);
      const chat = useChat.getState();
      if (found && found.text.trim().length >= MIN_SELECTION) {
        block = at?.element ?? null;
        shown = null;
        chat.setSelection(thread, selectionChip(found, false));
        return;
      }
      const t = chat.threads[thread];
      if (!t || !following(t) || !at || at.snapshot.text.trim().length < MIN_SELECTION) return;
      const chip = blockChip(at.snapshot);
      if (at.element === block) {
        // The same block: its words are kept up to date while its chip is there. A selection in it, or a chip taken off or sent, is left alone.
        if (!shown || !t.context.some((c) => chipKey(c) === shown)) return;
      }
      block = at.element;
      shown = chipKey(chip);
      chat.setSelection(thread, chip);
    };
    const on = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(read, SELECTION_DELAY_MS);
    };
    document.addEventListener("selectionchange", on);
    // What was selected as the chat was asked for counts too, though the cursor may be in the chat's box by now.
    const left = takeLeftSelection();
    if (left) read(left);
    else on();
    return () => {
      document.removeEventListener("selectionchange", on);
      if (timer) clearTimeout(timer);
    };
  }, [thread, mode]);
}
