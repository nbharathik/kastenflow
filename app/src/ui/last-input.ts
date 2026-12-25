// Which the person used last, the keyboard or the pointer. A menu opened from
// the keyboard starts on its first entry; one opened with the pointer waits
// for it.
//
// It also marks the page with how the focus came to where it is
// (`data-tabbed` on the root element): after Tab the ring shows where you are.
// A field the app or a click puts the cursor in has its caret for that, and
// only a stronger line (`.ui-search` in kit.css).

let keyboard = false;
let tab = false;

/** Also told to the styles, as `data-by-keys` on the root: what is picked by key shows more than what was clicked. */
function used(keys: boolean): void {
  if (keys === keyboard) return;
  keyboard = keys;
  document.documentElement.toggleAttribute("data-by-keys", keys);
}

if (typeof window !== "undefined") {
  window.addEventListener(
    "keydown",
    (event) => {
      used(true);
      tab = event.key === "Tab" && !event.ctrlKey && !event.altKey && !event.metaKey;
    },
    true,
  );
  window.addEventListener(
    "pointerdown",
    () => {
      used(false);
      tab = false;
    },
    true,
  );
  window.addEventListener("focusin", () => void document.documentElement.toggleAttribute("data-tabbed", tab), true);
}

/** Whether the last thing pressed was a key. */
export const byKeyboard = (): boolean => keyboard;
