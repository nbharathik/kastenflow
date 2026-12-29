// The arrow keys in the view beside: the page in the peek goes with them.
// A list with keys of its own (ui/useListKeys) says so itself. In any other
// view the peek looks where the arrow key went, and in a view that leaves the
// arrows alone, up and down are the previous and the next page.

import { useEffect } from "react";

import { peekStep } from "../../features/peek/order";
import { usePeek } from "../../features/peek/store";
import { modalOpen, typingIn } from "../../lib/keys";
import { openRowOf } from "./open-row";

/** The page follows once the keys rest this long: a held key does not open every page it passes. */
const FOLLOW_MS = 120;

/** The row the keys are on: the focus, or what a grid says is current. */
function rowOfKeys(): HTMLElement | null {
  const { activeElement } = document;
  const current = activeElement?.getAttribute("aria-activedescendant");
  return ((current && document.getElementById(current)) || activeElement)?.closest<HTMLElement>(".kasten-pane [data-opens]") ?? null;
}

export function useFollowKeys(): void {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ours = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (!/^Arrow/.test(event.key) || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
      return Boolean(target?.closest?.("[data-peek-closes] .kasten-pane")) && !target!.closest('[data-list-keys], [role="menu"], .kasten-popup') && !typingIn(target) && !modalOpen();
    };
    // Before the view has the key, which it may keep to itself: where the keys are then is looked at a moment later.
    const onEarly = (event: KeyboardEvent) => {
      if (!ours(event)) return;
      const was = rowOfKeys();
      clearTimeout(timer);
      timer = setTimeout(() => {
        const row = rowOfKeys();
        if (row && row !== was && usePeek.getState().peek) usePeek.getState().open(row.dataset.opens!, undefined, { along: true });
      }, FOLLOW_MS);
    };
    // After it, with the key left over.
    const onLate = (event: KeyboardEvent) => {
      const down = event.key === "ArrowDown";
      if (event.defaultPrevented || (!down && event.key !== "ArrowUp") || !ours(event)) return;
      if (!rowOfKeys() || !peekStep(down ? 1 : -1)) return;
      event.preventDefault();
      clearTimeout(timer);
      const row = openRowOf(usePeek.getState().row ?? "");
      (row?.matches("button, a, [tabindex]") ? row : row?.querySelector<HTMLElement>("button, a[href], [tabindex]"))?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", onEarly, true);
    window.addEventListener("keydown", onLate);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onEarly, true);
      window.removeEventListener("keydown", onLate);
    };
  }, []);
}
