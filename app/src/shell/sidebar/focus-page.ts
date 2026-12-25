import { firstVisible } from "../visible-dom";

/** Looked for this long: a page's first opening also loads its editor, which takes a slow computer its time. */
const EVERY_MS = 60;
const WAIT_MS = 20_000;

/** Puts the caret in the page called `title` that is about to open in the pane in use, once it is there: in its text, or in its title with
 * the words picked, to be written over, or in the first empty line of a list ("blank"), as a template leaves them. A person who presses or clicks anything meanwhile stays where they are. */
export function focusPageSoon(title: string, part: "text" | "title" | "blank" = "text"): void {
  const until = performance.now() + WAIT_MS;
  const went = new AbortController();
  for (const kind of ["keydown", "pointerdown"]) window.addEventListener(kind, () => went.abort(), { capture: true, signal: went.signal });
  const look = () => {
    if (went.signal.aborted) return;
    if (performance.now() > until) return went.abort();
    // Only a split window marks the pane in use.
    const pane = firstVisible(".kasten-pane.is-focused") ?? firstVisible(".kasten-pane");
    const shown = pane?.querySelector<HTMLTextAreaElement>(".kasten-page-title")?.value === title;
    const text = shown ? pane?.querySelector<HTMLElement>(".ProseMirror[contenteditable='true']") : null;
    if (text) {
      const field = part === "title" ? pane?.querySelector<HTMLTextAreaElement>(".kasten-page-title") : null;
      (field ?? text).focus({ preventScroll: true });
      field?.select();
      const blank = part === "blank" && [...text.querySelectorAll("li p")].find((line) => !line.textContent);
      if (blank) document.getSelection()?.collapse(blank, 0);
      went.abort();
    } else setTimeout(look, EVERY_MS);
  };
  setTimeout(look, EVERY_MS);
}
