// What happens after G: the next key goes to a view, whatever has the focus,
// and does nothing else. Without one, a card lists the letters after a
// moment. Escape, a click, any other key or some seconds end it.

import { create } from "zustand";

import { editing } from "../../lib/keys";
import { GO_KEYS } from "../shortcuts/go-keys";

/** This long without a letter, and the card lists them. */
export const CARD_AFTER_MS = 600;
/** And this long after that, G is forgotten. */
export const CARD_STAYS_MS = 6000;

export const useGo = create<{ card: boolean }>()(() => ({ card: false }));

let stop: (() => void) | null = null;

/** Ends the wait for a letter, if there is one. */
export const endGo = (): void => stop?.();

/** Waits for the letter; `run` is given the command it names. */
export function startGo(run: (id: string) => void): void {
  endGo();
  const onKey = (event: KeyboardEvent) => {
    // A key that only holds another says nothing yet; G held down is one press.
    if (["Shift", "Control", "Alt", "Meta", "CapsLock"].includes(event.key) || event.repeat) return;
    endGo();
    // The focus went into a text meanwhile, or it is a shortcut of its own.
    if (event.isComposing || editing(event.target) || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key !== "Escape" && event.key.length !== 1) return;
    // The letter is for going only: the view in front has letters of its own.
    event.preventDefault();
    event.stopImmediatePropagation();
    const id = GO_KEYS[event.key.toUpperCase()];
    if (id && event.key !== "Escape") run(id);
  };
  let timer = setTimeout(() => {
    useGo.setState({ card: true });
    timer = setTimeout(endGo, CARD_STAYS_MS);
  }, CARD_AFTER_MS);
  window.addEventListener("keydown", onKey, true);
  window.addEventListener("pointerdown", endGo, true);
  window.addEventListener("blur", endGo);
  stop = () => {
    stop = null;
    clearTimeout(timer);
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("pointerdown", endGo, true);
    window.removeEventListener("blur", endGo);
    useGo.setState({ card: false });
  };
}
