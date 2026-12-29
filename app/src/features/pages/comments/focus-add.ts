// Puts the cursor in the field for a comment on the page, from outside the
// Comments tab ("Add a comment"): at once, or as soon as the tab is there and
// the comments are read.

import { useEffect, type RefObject } from "react";
import { create } from "zustand";

import { useWorkspace } from "../../workspace/store";

/** A tab that takes longer than this no longer takes the cursor: the person has gone on. */
const WAIT_MS = 5_000;

const useAsked = create<{ asked: { pane: string; at: number } | null }>()(() => ({ asked: null }));

/** Asks the Comments tab of `pane` (the focused one unless said) to take the cursor. Opening the tab is the caller's. */
export const focusAddComment = (pane = useWorkspace.getState().layout.focus): void => useAsked.setState({ asked: { pane, at: Date.now() } });

/** For the field itself: `pane` is whose panel it stands in, null when it is not the one that is meant. */
export function useAddFocus(field: RefObject<HTMLTextAreaElement | null>, pane: string | null): void {
  const asked = useAsked((s) => s.asked);
  useEffect(() => {
    const el = field.current;
    if (!el || !asked || asked.pane !== pane) return;
    useAsked.setState({ asked: null });
    if (Date.now() - asked.at > WAIT_MS) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [asked, pane, field]);
}
