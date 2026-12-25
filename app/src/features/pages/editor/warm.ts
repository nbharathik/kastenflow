// Warms the page editor while the window is idle: the first of its editors
// (pool.ts) opens and saves a sample page with the common blocks. The browser
// compiles the editor's code the first time it runs, which makes a session's
// first page open several times slower than later ones; after a warm-up it
// opens as fast as the rest, in an editor that is there already.

import { openIn } from "./crepe";
import { forgetUndo } from "./kept-undo";
import { milkdownCodec } from "./milkdown-codec";
import { forgetParsed, parsed } from "./parsed";
import { editorReady, giveBack, readingEditor, takeEditor } from "./pool";
import { openNote } from "./session";

const SAMPLE = [
  "# Warm up",
  "",
  "Some **bold**, *italic*, `code` and a [[Link]] with ~~strike~~.",
  "",
  "## A list",
  "",
  "- [ ] A to-do",
  "- An item",
  "  1. A numbered one",
  "",
  "> [!note] A callout",
  "> With a line.",
  "",
  "<details><summary>A toggle</summary>",
  "",
  "Inside.",
  "",
  "</details>",
  "",
  "| a | b |",
  "| - | - |",
  "| 1 | 2 |",
  "",
  "```js",
  "const a = 1;",
  "```",
  "",
].join("\n");

let warmed = false;

export async function warmEditor(): Promise<void> {
  if (warmed) return;
  warmed = true;
  const place = document.createElement("div");
  place.setAttribute("aria-hidden", "true");
  place.className = "kasten-page-editor";
  place.style.cssText = "position:fixed;left:-10000px;top:0;width:720px;height:600px;overflow:hidden;visibility:hidden;pointer-events:none;contain:strict";
  try {
    await editorReady();
    const editor = takeEditor();
    // A page took it meanwhile, which warms it just as well.
    if (!editor) return;
    document.body.append(place);
    place.append(editor.host);
    openIn(editor.crepe);
    openNote(editor.crepe, SAMPLE).save();
    giveBack(editor);
    performance.mark?.("kasten:warm");
  } catch {
    // Only a speed-up.
  } finally {
    place.remove();
  }
}

/** A text longer than this takes too long to sort out in one go while somebody may be typing: it is left for the click. */
const AHEAD_CHARS = 20_000;

/** Sorts out the text of a page that will probably be opened next. */
export function parseAhead(body: string): void {
  if (body.length > AHEAD_CHARS) return;
  const crepe = readingEditor();
  if (crepe) parsed(milkdownCodec(crepe.editor.ctx), body, true);
}

/** Forgets the text and the undo of the pages that were open: another vault is opened. */
export function forgetPages(): void {
  forgetParsed();
  forgetUndo();
}
