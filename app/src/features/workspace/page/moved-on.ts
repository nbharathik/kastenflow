// Whether the person went on to something else while a page was loading. A new
// page puts the cursor in its title once it is there; whoever types in another
// field by then keeps it. What had the focus as the page was asked for does
// not count, and neither does what the app itself gave the focus to.

import { useCallback, useEffect, useLayoutEffect, useRef } from "react";

const FIELD = 'input, textarea, select, [contenteditable="true"]';
const OVER = '[role="dialog"], [role="menu"], [role="listbox"]';

/** Asks, for the page at `path`, whether the focus is somewhere the person took it since, so `title` must not have it. */
export function useMovedOn(path: string): (title: Element) => boolean {
  const pressed = useRef(false);
  useLayoutEffect(() => {
    pressed.current = false;
  }, [path]);
  useEffect(() => {
    const press = (event: Event) => {
      // A key still held down from the shortcut that made the page is not a new one.
      if (!(event instanceof KeyboardEvent && event.repeat)) pressed.current = true;
    };
    window.addEventListener("keydown", press, true);
    window.addEventListener("pointerdown", press, true);
    return () => {
      window.removeEventListener("keydown", press, true);
      window.removeEventListener("pointerdown", press, true);
    };
  }, []);
  return useCallback((title) => {
    const held = document.activeElement;
    if (!pressed.current || !held) return false;
    // The peek the title is in is a dialog too: its own buttons are no reason to stay out.
    const over = held.closest(OVER);
    return held.matches(FIELD) || (over !== null && !over.contains(title));
  }, []);
}
