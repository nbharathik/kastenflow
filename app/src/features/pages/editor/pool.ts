// The window's page editors, made once and used again: opening a page gives a
// ready one the page (crepe.ts, `openIn`), and leaving it gives the editor
// back. One is always kept ready beside those in use, so that the page that
// comes next can be there in the frame the last one goes.
//
// A page is only ever written by the page editor that holds its editor: what
// it hears comes by the view made for that page, and that view is destroyed
// before the editor goes to another (see PageEditor.tsx).

import type { Crepe } from "@milkdown/crepe";

import { whenIdle } from "../../../lib/idle";
import { closeIn, createKastenCrepe } from "./crepe";
import { setReadiness } from "./ready";

export interface PooledEditor {
  crepe: Crepe;
  /** Its place in a page; it is moved whole. */
  host: HTMLElement;
}

/** Editors kept while no page needs them. */
const SPARE = 2;

const spare: PooledEditor[] = [];
/** The first one made holds the schema of all of them (shared-schema.ts), so it stays. */
let first: PooledEditor | null = null;
let making: Promise<void> | null = null;

async function make(): Promise<void> {
  const host = document.createElement("div");
  host.className = "kasten-page-host";
  const crepe = await createKastenCrepe(host, {}, true);
  const editor = { crepe, host };
  // Not before it is whole: one that could not be made must leave the next try its turn.
  first ??= editor;
  spare.push(editor);
}

/** An editor that is ready now, or null. */
export function takeEditor(): PooledEditor | null {
  const editor = spare.pop() ?? null;
  // The next one is made when the page is drawn and nothing else is to do.
  if (spare.length === 0) whenIdle(() => void editorReady().catch(() => {})); // Opening a page tries again, and says what is wrong.
  return editor;
}

/** Settles when an editor is ready: at once in all but a window's first moments. */
export function editorReady(): Promise<void> {
  if (spare.length > 0) return Promise.resolve();
  // One after the other: the first has to be whole before its schema can be shared.
  making ??= make().finally(() => (making = null));
  return making;
}

/** The editor whose parser reads text ahead, once there is one. A page may be in it: reading touches no view. */
export const readingEditor = (): Crepe | null => first?.crepe ?? null;

/** Whether an editor is ready now. */
export const hasEditor = (): boolean => spare.length > 0;

/** Takes an editor back, with the page it held taken out of it. */
export function giveBack(editor: PooledEditor): void {
  closeIn(editor.crepe);
  editor.host.remove();
  if (spare.length < SPARE || editor === first) spare.push(editor);
  else void editor.crepe.destroy();
}

setReadiness(() => (hasEditor() ? null : editorReady()));
