// Which the person used last, the keyboard or the pointer. A menu opened from
// the keyboard starts on its first entry; one opened with the pointer waits
// for it.

let keyboard = false;

if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => void (keyboard = true), true);
  window.addEventListener("pointerdown", () => void (keyboard = false), true);
}

/** Whether the last thing pressed was a key. */
export const byKeyboard = (): boolean => keyboard;
