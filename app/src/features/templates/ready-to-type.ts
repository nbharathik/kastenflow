// After a template is picked the page is drawn anew, and what had the focus is
// gone. The keyboard goes to the page's title, or to its text when the title
// has been written already. A page can take a while to open (a large vault, a
// slow disk), so it is waited for, until the person does something else.

import { firstVisible } from "../../shell/visible-dom";
import { focusIsLost } from "../../ui/place";

const EVERY_MS = 60;
/** The page may be drawn once more after it is there, which takes the focus away again. */
const SETTLES_MS = 3000;
/** A page that is not there by now is not coming: it could not be made or opened. */
const MOST_MS = 60_000;

const TITLE = ".kasten-page-title";
const TEXT = ".kasten-page-editor .ProseMirror";

const inThePage = (at: EventTarget | null): boolean => at instanceof Element && at.closest(`${TITLE}, ${TEXT}`) !== null;

const inPane = <T extends HTMLElement>(what: string) => firstVisible<T>(`.kasten-pane.is-focused ${what}`) ?? firstVisible<T>(what);

/** The box of the page in front, which has the focus for want of anything better once the page is opened (shell/page-focus.ts). */
export const pageBox = (): HTMLElement | undefined => inPane<HTMLElement>(".kasten-page-main") ?? undefined;

/** Puts the keyboard in the page; whether it is there now. */
function toPage(titled: boolean): boolean {
  const title = inPane<HTMLTextAreaElement>(TITLE);
  if (titled && title?.value) inPane(TEXT)?.focus({ preventScroll: true });
  else if (title && !title.readOnly) {
    title.focus({ preventScroll: true });
    title.select();
  }
  return inThePage(document.activeElement);
}

let stopLast = () => {};

/** Puts the keyboard in the page as soon as it is there. `titled`: a title it has already was the person's own. `before`: the
 * box of the page that was in front, which stays until the new one is read and is not the one to write in. */
export function readyToType(titled = false, before?: HTMLElement): void {
  stopLast();
  const from = performance.now();
  let timer = 0;
  let there = false;
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener("pointerdown", onAct, true);
    document.removeEventListener("keydown", onAct, true);
  };
  // A press or a key anywhere but in the page itself is something else, done on purpose. A key still held down is not.
  const onAct = (event: Event) => {
    if ((event as KeyboardEvent).repeat || inThePage(event.target)) return;
    stop();
  };
  const look = () => {
    const held = document.activeElement;
    const free = focusIsLost() || (held?.hasAttribute("data-focus-rests") && held !== before);
    if (free ? toPage(titled) : inThePage(held)) there = true;
    if (performance.now() - from < (there ? SETTLES_MS : MOST_MS)) timer = window.setTimeout(look, EVERY_MS);
    else stop();
  };
  stopLast = stop;
  document.addEventListener("pointerdown", onAct, true);
  document.addEventListener("keydown", onAct, true);
  timer = window.setTimeout(look, 0);
}
