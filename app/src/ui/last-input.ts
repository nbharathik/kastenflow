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
/** A press is under way: the pointer went down and has not come up. */
let pressing = false;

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
      pressing = true;
    },
    true,
  );
  for (const over of ["pointerup", "pointercancel"]) window.addEventListener(over, () => void (pressing = false), true);
  window.addEventListener("focusin", () => void document.documentElement.toggleAttribute("data-tabbed", tab), true);
}

/** Whether the last thing pressed was a key. */
export const byKeyboard = (): boolean => keyboard;

/** Does `then` once the press under way is over, or at once without one. For what goes when the focus leaves it: gone any sooner,
 * the page would move under the pointer, and the click would land on something else. */
export function afterPress(then: () => void): void {
  if (!pressing) return then();
  const over = () => {
    window.removeEventListener("pointerup", over, true);
    window.removeEventListener("pointercancel", over, true);
    // The click comes after the pointer is up.
    setTimeout(then);
  };
  window.addEventListener("pointerup", over, true);
  window.addEventListener("pointercancel", over, true);
}

/** For `onBlur` of a field that goes when it is left empty: calls `gone` if it was. Another window in front is no reason to go. */
export function leftEmpty(field: HTMLInputElement, gone: () => void): void {
  if (!document.hasFocus()) return;
  afterPress(() => {
    if (field.isConnected && document.activeElement !== field && !field.value.trim()) gone();
  });
}
