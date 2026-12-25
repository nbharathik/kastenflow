// Forms in Settings that hold something typed and not saved yet: a key, an
// address, a new provider. The window counts them, and asks before it closes
// or shows another group while there is one, so a press in the wrong place
// loses nothing.

import { useEffect, type KeyboardEvent } from "react";
import { create } from "zustand";

interface Drafts {
  count: number;
  /** What waits for "Leave without saving?", while that is asked. */
  asked: (() => void) | null;
}

export const useDrafts = create<Drafts>(() => ({ count: 0, asked: null }));

/** Says that the form drawn here holds something not saved, for as long as `unsaved` is true. */
export function useDraft(unsaved: boolean): void {
  useEffect(() => {
    if (!unsaved) return;
    const add = (n: number) => useDrafts.setState((s) => ({ count: s.count + n }));
    add(1);
    return () => add(-1);
  }, [unsaved]);
}

/** Does `then`, or asks first when a form would lose what was typed. */
export function leave(then: () => void): void {
  if (useDrafts.getState().count === 0) then();
  else useDrafts.setState({ asked: then });
}

/** Escape in a form leaves the form, not the window around it. */
export const leavesOnEscape = (onDone: () => void) => (event: KeyboardEvent) => {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  event.preventDefault();
  leave(onDone);
};
