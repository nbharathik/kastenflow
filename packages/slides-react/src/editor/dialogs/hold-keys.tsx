// The keys while a dialog is on its way. A dialog's code is loaded the first time one is asked for, and somebody who presses Ctrl+K and
// types on does not wait for it: the letters belong to the dialog from the moment it was asked for, never to the slide behind it. They are
// held here and typed into the dialog's field once it has the focus.

import { useLayoutEffect, useRef } from "react";

import { lastEditorRoot } from "../focus/home.ts";

/** How often, and at what distance in milliseconds, to look whether the dialog has the focus. */
const LOOKS = 40;
const LOOK_EVERY = 16;

const dialogField = (): HTMLInputElement | HTMLTextAreaElement | null => {
  const at = document.activeElement;
  return (at instanceof HTMLInputElement || at instanceof HTMLTextAreaElement) && at.closest(".ks-dialog") ? at : null;
};

/** Types into a field the way a person would, so that whoever follows the field hears of it. */
function typeInto(field: HTMLInputElement | HTMLTextAreaElement, words: string): void {
  const proto = field instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const set = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  set?.call(field, field.value + words);
  field.dispatchEvent(new Event("input", { bubbles: true }));
}

/** Holds every key from now on; `done` gives what was typed to the dialog as soon as it can take it, `drop` forgets it. */
export function holdKeys(onEscape: () => void): { done(): void; drop(): void } {
  // Both taken now: the page and the editor may be closed while the dialog is on its way, and then nobody waits for these keys.
  const page = document;
  const editor = lastEditorRoot();
  let words = "";
  const onKey = (event: KeyboardEvent): void => {
    // The dialog is there: the keys are its own.
    if (page.activeElement?.closest(".ks-dialog")) return;
    const chord = event.ctrlKey || event.metaKey || event.altKey;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.key === "Escape") onEscape();
    else if (event.key === "Backspace" && !chord) words = words.slice(0, -1);
    else if (event.key.length === 1 && !chord) words += event.key;
  };
  const release = (): void => page.removeEventListener("keydown", onKey, true);
  page.addEventListener("keydown", onKey, true);
  return {
    drop: release,
    done() {
      let looks = 0;
      const look = (): void => {
        const there = page.activeElement?.closest(".ks-dialog");
        const coming = looks < LOOKS && (editor === null || editor.isConnected);
        if (!there && coming) {
          looks += 1;
          setTimeout(look, LOOK_EVERY);
          return;
        }
        release();
        const field = there && words ? dialogField() : null;
        if (field) typeInto(field, words);
      };
      setTimeout(look, 0);
    },
  };
}

/** Shown in place of a dialog that is still loading: nothing to see, but the keys are held for it. */
export function HoldKeys({ onClose }: { onClose(): void }): null {
  const close = useRef(onClose);
  close.current = onClose;
  useLayoutEffect(() => {
    let closed = false;
    const held = holdKeys(() => {
      closed = true;
      close.current();
    });
    return () => (closed ? held.drop() : held.done());
  }, []);
  return null;
}
