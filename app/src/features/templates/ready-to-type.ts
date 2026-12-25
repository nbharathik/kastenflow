// After a template is picked the page is drawn anew, and what had the focus is
// gone. The keyboard goes to the page's title, or to its text when the title
// has been written already.

import { firstVisible } from "../../shell/visible-dom";
import { focusIsLost } from "../../ui/place";

const EVERY_MS = 60;
const FOR_MS = 3000;

const inPane = <T extends HTMLElement>(what: string) => firstVisible<T>(`.kasten-pane.is-focused ${what}`) ?? firstVisible<T>(what);

/** The box of the page in front, which has the focus for want of anything better once the page is opened (shell/page-focus.ts). */
export const pageBox = (): HTMLElement | undefined => inPane<HTMLElement>(".kasten-page-main") ?? undefined;

function toPage(titled: boolean): void {
  const title = inPane<HTMLTextAreaElement>(".kasten-page-title");
  if (titled && title?.value) return inPane(".kasten-page-editor .ProseMirror")?.focus({ preventScroll: true });
  if (!title || title.readOnly) return;
  title.focus({ preventScroll: true });
  title.select();
}

/** Puts the keyboard in the page as soon as it is there. `titled`: a title it has already was the person's own. `before`: the
 * box of the page that was in front, which stays until the new one is read and is not the one to write in. */
export function readyToType(titled = false, before?: HTMLElement): void {
  const until = performance.now() + FOR_MS;
  const look = () => {
    // A press or a click elsewhere in the meantime is on purpose.
    const held = document.activeElement;
    if (focusIsLost() || (held?.hasAttribute("data-focus-rests") && held !== before)) toPage(titled);
    if (performance.now() < until) setTimeout(look, EVERY_MS);
  };
  setTimeout(look, 0);
}
