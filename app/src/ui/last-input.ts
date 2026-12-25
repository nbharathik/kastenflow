// Which the person used last, the keyboard or the pointer. A menu opened from
// the keyboard starts on its first entry; one opened with the pointer waits
// for it.

let keyboard = false;

/** Also told to the styles, as `data-by-keys` on the root: what is picked by key shows more than what was clicked. */
function used(keys: boolean): void {
  if (keys === keyboard) return;
  keyboard = keys;
  document.documentElement.toggleAttribute("data-by-keys", keys);
}

if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => used(true), true);
  window.addEventListener("pointerdown", () => used(false), true);
}

/** Whether the last thing pressed was a key. */
export const byKeyboard = (): boolean => keyboard;
