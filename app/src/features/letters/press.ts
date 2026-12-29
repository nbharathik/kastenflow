// Pressing a thing by its letters, as the thing expects to be pressed.

import { isEditor, isField } from "./find";

/** What answers to a click alone, as from Enter. The rest is pressed as with a mouse. */
const CLICKED = 'a[href], button, input, summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="menuitemcheckbox"], [role="menuitemradio"], [role="checkbox"], [role="switch"], [role="radio"]';

const canFocus = (el: HTMLElement): boolean => el.tabIndex >= 0 || el.matches("a[href], button, input, select, textarea, summary, [tabindex]");

function send(el: HTMLElement, type: string, more: PointerEventInit = {}): boolean {
  const box = el.getBoundingClientRect();
  const at = { bubbles: true, cancelable: true, composed: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2, detail: 1, ...more };
  const Kind = type.startsWith("pointer") && typeof PointerEvent === "function" ? PointerEvent : MouseEvent;
  return el.dispatchEvent(new Kind(type, type.startsWith("pointer") ? { pointerId: 1, pointerType: "mouse", isPrimary: true, ...at } : at));
}

/** What a press on `el` gives the focus: itself, or the nearest around it that can have it. */
function focusOf(el: HTMLElement): HTMLElement | null {
  for (let at: HTMLElement | null = el; at; at = at.parentElement) if (canFocus(at)) return at;
  return null;
}

export function pressIt(el: HTMLElement): void {
  if (!el.isConnected) return;
  if (isEditor(el) || isField(el)) {
    el.focus();
    // At the end of what is written there, to go on with it.
    if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.selectionStart !== null)) el.setSelectionRange(el.value.length, el.value.length);
    return;
  }
  if (el instanceof HTMLSelectElement || el.matches('input[type="range"], [role="slider"]')) {
    el.focus();
    try {
      (el as Partial<HTMLSelectElement>).showPicker?.();
    } catch {
      // The browser wants a press of its own: the arrows change it from here.
    }
    return;
  }
  const clicked = el.matches(CLICKED);
  if (!clicked) send(el, "pointerdown", { buttons: 1 });
  // A thing that keeps the focus where it is (a button over a text, an entry under a field) says so here.
  if (send(el, "mousedown", { buttons: 1 })) focusOf(el)?.focus({ preventScroll: true });
  if (!clicked) send(el, "pointerup");
  if (!el.isConnected) return;
  send(el, "mouseup");
  // Without a count of presses it is the keyboard's click, which buttons that act as they are pressed go by.
  if (clicked) el.click();
  else send(el, "click");
}
