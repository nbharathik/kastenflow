import { focusIsLost } from "../../ui/place";
import { firstVisible } from "../visible-dom";

/** Looked for this long: a page's first opening also loads its editor. */
const WAIT_MS = 5000;

/** Puts the caret in the page called `title` that is about to open in the pane in use, once it is there. A person who has gone somewhere else meanwhile stays there. */
export function focusPageSoon(title: string): void {
  const until = performance.now() + WAIT_MS;
  const look = () => {
    if (!focusIsLost() || performance.now() > until) return;
    const pane = firstVisible<HTMLElement>(".kasten-pane.is-focused");
    const shown = pane?.querySelector<HTMLTextAreaElement>('textarea[aria-label="Page title"]')?.value === title;
    const text = shown ? pane?.querySelector<HTMLElement>(".ProseMirror[contenteditable='true']") : null;
    if (text) text.focus({ preventScroll: true });
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}
