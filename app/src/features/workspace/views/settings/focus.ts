// Where the keyboard goes in Settings: to a row's own control after a jump to
// it, and on from a button that goes away once it is pressed.

import { useLayoutEffect, useRef, type RefObject } from "react";

import { FOCUSABLE } from "../../../../ui/focus-trap";
import { focusIsLost, giveFocus } from "../../../../ui/place";

/** What the keyboard works in a row or a block: the choice that is on, or the first control; not what stands beside its name. */
function controlOf(row: HTMLElement): HTMLElement | null {
  const own = row.querySelector<HTMLElement>(".kasten-set-control");
  const from = own ?? row;
  return from.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ?? [...from.querySelectorAll<HTMLElement>(FOCUSABLE)].find((el) => !el.closest(".kasten-set-label")) ?? null;
}

/** Gives the focus to a row's control, or to the row itself when it has none. */
export function focusRow(row: HTMLElement): void {
  if (giveFocus(controlOf(row))) return;
  row.tabIndex = -1;
  giveFocus(row);
}

/** For a button of a row that goes once its work is done: when it went with the focus, the row's control has it. */
export function useHandsFocusOn(): RefObject<HTMLButtonElement | null> {
  const button = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const el = button.current;
    const row = el?.closest<HTMLElement>(".kasten-set-row, .kasten-set-block");
    return () => {
      if (!row || document.activeElement !== el) return;
      queueMicrotask(() => focusIsLost() && focusRow(row));
    };
  }, []);
  return button;
}
