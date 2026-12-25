// Writes the page now and then while a large paste goes in, or its pictures are
// being kept: the app can end at any moment, and until then what was typed and
// pasted would be on the screen alone.

import type { EditorView } from "@milkdown/kit/prose/view";

import { spellAhead } from "./paste-big";

/** A paste that is in sooner is written once, at its end. */
const EVERY_MS = 2_000;
/** Writing takes no more than this share of the time: a very long page is written less often. */
const SHARE = 1 / 20;

/** Calls `write` now and then, each time with the text of the paste prepared a little at a time, so that it holds the window for a
 * moment only. Returns how to stop. */
export function writeMeanwhile(view: EditorView, write: () => void): () => void {
  let timer: ReturnType<typeof setTimeout>;
  const go = () => {
    if (view.isDestroyed) return;
    let wait = 0;
    if (!spellAhead(view)) {
      const began = performance.now();
      write();
      wait = Math.max(EVERY_MS, (performance.now() - began) / SHARE);
    }
    timer = setTimeout(go, wait);
  };
  timer = setTimeout(go, EVERY_MS);
  return () => clearTimeout(timer);
}
