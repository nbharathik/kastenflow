// What Settings asks before a form with something in it goes. Kept apart from
// the forms (drafts.ts): the window itself is in the first page's bundle, and
// the list of settings, which the forms know, is not.

import { create } from "zustand";

import { closeSettings } from "./jump";

interface Drafts {
  /** How many forms hold something typed and not saved yet. */
  count: number;
  /** How many of them are in what a search found, where the next letter may take them away. */
  found: number;
  /** What waits for "Leave without saving?", while that is asked. */
  asked: (() => void) | null;
}

export const useDrafts = create<Drafts>(() => ({ count: 0, found: 0, asked: null }));

/** Does `then`, or asks first when a form would lose what was typed. */
export function leave(then: () => void): void {
  if (useDrafts.getState().count === 0) then();
  else useDrafts.setState({ asked: then });
}

/** Closes Settings, then does `then`. A number typed a moment ago is saved as its box is left, which closing the window does too. */
export function leaveSettings(then?: () => void): void {
  leave(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    closeSettings();
    then?.();
  });
}
