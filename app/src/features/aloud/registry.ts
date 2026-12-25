// The page editors open in the window, so the page menu and the palette can
// have the one in front read aloud. It imports almost nothing: the palette is
// on the start-up path and neither the editor nor the player is.

import type { EditorView } from "@milkdown/kit/prose/view";

import { said } from "../../lib/said";
import { isShown } from "../../shell/visible-dom";
import { useWorkspace } from "../workspace/store";

/** The words picked, else from the caret; or the page from its start. */
export type ReadFrom = "here" | "start";

export interface Readable {
  view: EditorView;
  /** Whether a person has put the caret in the text. */
  caretPut(): boolean;
}

const open = new Set<Readable>();
const closing = new Set<(view: EditorView) => void>();

/** Registers an editor; returns how to forget it. */
export function registerReadable(entry: Readable): () => void {
  open.add(entry);
  return () => {
    open.delete(entry);
    closing.forEach((hear) => hear(entry.view));
  };
}

/** Tells `hear` of each editor that closes, until the returned function is called. */
export function onReadableClosed(hear: (view: EditorView) => void): () => void {
  closing.add(hear);
  return () => void closing.delete(hear);
}

/** The editors on screen: the focused one first, then the focused pane's. */
function inFront(): Readable | undefined {
  const live = [...open].filter(({ view }) => view.dom.isConnected && isShown(view.dom));
  const rank = ({ view: { dom } }: Readable) => (dom.contains(document.activeElement) ? 0 : dom.closest(".kasten-pane.is-focused") ? 1 : 2);
  return live.sort((a, b) => rank(a) - rank(b))[0];
}

const words = said("Could not start reading aloud");

/** Reads the page in front aloud. Says why when there is none. */
export function readAloud(from: ReadFrom): void {
  const page = inFront();
  if (!page) return useWorkspace.getState().toast("Open a page to read aloud");
  void import("./read-page").then((m) => m.readPage(page, from)).catch(words);
}
