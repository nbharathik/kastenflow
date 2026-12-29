// Forms in Settings that hold something typed and not saved yet: a key, an
// address, a new provider. The window counts them (leaving.ts), and asks before
// it closes or shows another group while there is one, so a press in the wrong
// place loses nothing.

import { useEffect, type KeyboardEvent } from "react";

import { leave, useDrafts } from "./leaving";
import { useSettingsView } from "./view";

/** Says that the form drawn here holds something not saved, for as long as `unsaved` is true. */
export function useDraft(unsaved: boolean): void {
  const found = useSettingsView().matching !== null;
  useEffect(() => {
    if (!unsaved) return;
    const add = (n: number) => useDrafts.setState((s) => ({ count: s.count + n, found: s.found + (found ? n : 0) }));
    add(1);
    return () => add(-1);
  }, [unsaved, found]);
}

/** Escape in a form leaves the form, not the window around it. */
export const leavesOnEscape = (onDone: () => void) => (event: KeyboardEvent) => {
  if (event.key !== "Escape" || event.defaultPrevented) return;
  event.preventDefault();
  leave(onDone);
};
