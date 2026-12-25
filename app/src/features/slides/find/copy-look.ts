// Whether slides that are copied take the look of the deck they go to or keep their own: chosen in "Copy to…" and remembered on this computer.

import type { CopyLook } from "./copy-slides";

const KEY = "kasten-copied-slides-look";

export function lastLook(): CopyLook {
  try {
    return localStorage.getItem(KEY) === "own" ? "own" : "deck";
  } catch {
    return "deck";
  }
}

export function rememberLook(look: CopyLook): void {
  try {
    localStorage.setItem(KEY, look);
  } catch {
    // Not remembered: the next copy starts from the deck's look again.
  }
}
