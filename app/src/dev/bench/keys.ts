// Typing into the page on the screen, the way the keyboard does.

import { round, type Run } from "./report";
import { shownEditor, watchPage } from "./watch-page";
import { sleep } from "./open-page";

/** Puts the caret at the end of `block` (the page itself when none is given) and types `text` there. */
export function typeInto(text: string, block?: Element): boolean {
  const editor = shownEditor();
  if (!editor) return false;
  editor.focus();
  const selection = getSelection();
  if (selection) {
    selection.selectAllChildren(block ?? editor);
    selection.collapseToEnd();
  }
  return document.execCommand("insertText", false, text);
}

const drawn = () => new Promise<number>((resolve) => requestAnimationFrame(() => setTimeout(() => resolve(performance.now()))));

/** Types each letter of `text` at the end of `block`: a run for each, from the key to its frame, with the editor's updates it cost. */
export async function timedKeys(text: string, block: () => Element | undefined): Promise<Run[]> {
  const runs: Run[] = [];
  for (const letter of text) {
    const watched = await watchPage();
    const from = performance.now();
    if (!typeInto(letter, block())) throw new Error("No page to type into");
    const ms = round((await drawn()) - from);
    runs.push({ ms, marks: [], seen: watched.stop() });
    await sleep(40);
  }
  return runs;
}

/** Undoes, at most `most` times, until `read` gives `text` again; says whether it does. */
export async function undoTo(text: string, read: () => string, most: number): Promise<boolean> {
  for (let i = 0; i < most && read() !== text; i++) {
    const editor = shownEditor();
    if (!editor) return false;
    editor.focus();
    const mac = /Mac/.test(navigator.platform);
    editor.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", keyCode: 90, ctrlKey: !mac, metaKey: mac, bubbles: true, cancelable: true }));
    await sleep(20);
  }
  return read() === text;
}
