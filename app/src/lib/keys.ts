// Keys a view takes from the whole window (the calendar's, triage's, the
// reader's): never keys typed into a field, keys something else already
// took, or keys meant for another pane.

/** Whether keys typed at `target` go into a field or an editor. */
export function typingIn(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el?.tagName) return false;
  return el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName);
}

/** Text being written in. A checkbox or a slider is an input too, but holds none. */
const TEXT = 'textarea, select, input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="button"]):not([type="submit"]):not([type="color"])';

/** Whether a letter pressed at `target` would be written there. */
export function editing(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  const host = el.closest("[contenteditable]");
  return el.isContentEditable || el.matches(TEXT) || (host !== null && host.getAttribute("contenteditable") !== "false");
}

/** Whether a key pressed in the window is free for a view to take. */
export function freeKey(event: KeyboardEvent): boolean {
  return !event.defaultPrevented && !event.isComposing && !typingIn(event.target);
}

/** Whether a dialog is open (`ui/Modal` and every other dialog set `aria-modal`): a key is then the dialog's, not the page behind it. */
export function modalOpen(): boolean {
  return typeof document !== "undefined" && document.querySelector('[aria-modal="true"]') !== null;
}

/** Whether `event` is `letter` with Ctrl (Cmd on a Mac) and no other modifier,
 * so Ctrl+Shift+L (another command's key) is not taken for Ctrl+L. */
export function modKey(event: KeyboardEvent, letter: string): boolean {
  return (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === letter;
}

/** Whether `el` sits in the pane keys act on: the focused one, or the only one. */
export function inFocusedPane(el: HTMLElement | null): boolean {
  if (!el?.isConnected) return false;
  const pane = el.closest(".kasten-pane");
  return !pane || pane.classList.contains("is-focused") || document.querySelectorAll(".kasten-pane").length === 1;
}
