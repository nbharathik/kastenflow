import { useLayoutEffect, useRef } from "react";

import type { EditorUi, UiState } from "../ui-state.ts";
import { editorOf, focusIsLost, focusedNow, giveFocusBack } from "./home.ts";

/**
 * Gives the focus back when a part of the editor closes with the focus in it: to what had it as the part opened (`opener`), or to the slide
 * (`home`). `inside` finds the part's elements. A part that closes while the person is somewhere else moves nothing.
 */
export function useFocusBack(ui: EditorUi, isOpen: (state: UiState) => boolean, inside: string, to: "opener" | "home"): void {
  const open = useRef(isOpen(ui.state));
  const before = useRef<HTMLElement | null>(null);
  const lost = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    // Told before anything is drawn again: the focus is still where the person had it.
    const check = () => {
      const now = isOpen(ui.state);
      if (now === open.current) return;
      open.current = now;
      const focused = focusedNow();
      if (now) before.current = focused?.closest(inside) ? null : focused;
      else if (focused?.closest(inside)) lost.current = editorOf(focused);
    };
    return ui.subscribe(check);
  }, [ui, isOpen, inside]);

  // After the part is gone from the page, and the focus with it.
  useLayoutEffect(() => {
    const root = lost.current;
    if (!root || open.current) return;
    lost.current = null;
    giveFocusBack(to === "opener" ? before.current : null, root);
  });
}

/**
 * Where one thing takes the place of another with the focus in it, the focus goes to the head of the new one (`head`), not to the page. A new one
 * that took the focus itself, for words to be written in, keeps it. `shown` names what is in the place; null for nothing.
 */
export function useFocusToHead(ui: EditorUi, shown: (state: UiState) => string | null, inside: string, head: string): void {
  const last = useRef(shown(ui.state));
  const swapped = useRef<{ focused: HTMLElement; root: HTMLElement | null } | null>(null);

  useLayoutEffect(() => {
    const check = () => {
      const now = shown(ui.state);
      if (now === last.current) return;
      const swap = now !== null && last.current !== null;
      last.current = now;
      const focused = focusedNow();
      swapped.current = swap && focused?.closest(inside) ? { focused, root: editorOf(focused) } : null;
    };
    return ui.subscribe(check);
  }, [ui, shown, inside]);

  useLayoutEffect(() => {
    const from = swapped.current;
    if (!from) return;
    swapped.current = null;
    if (!focusIsLost() && document.activeElement !== from.focused) return;
    // The old one may still be there on its way out, with a head of its own.
    const heads = from.root?.querySelectorAll<HTMLElement>(head) ?? [];
    [...heads].find((found) => !found.closest("[inert]"))?.focus({ preventScroll: true });
  });
}
