// The undo of pages that were left, for when they come back: a tab that was
// not kept ready, Back and Forward, a peek that grows into a page. It is given
// back only to the very text it was left with. When the file says anything
// else, somebody else changed it, and the page starts with a clean history:
// undo never brings back text over a change made elsewhere.

import type { Node } from "@milkdown/kit/prose/model";
import { redoDepth, undoDepth } from "@milkdown/kit/prose/history";
import type { EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import type { Arrivals } from "../markdown/arrivals";

/** Where prosemirror-history keeps its steps in a state, and the message that puts them there (its key is not handed out). */
const HISTORY = "history$";

interface Kept {
  /** The text the page was left with, as it was given to be written. */
  body: string;
  doc: Node;
  history: unknown;
  /** Where each of its blocks came from, so what is undone is written with the bytes it had. */
  arrivals: Arrivals<Node>;
}

/** Pages kept, and how big all of them may be together (in the document's own measure, about a character each). */
const MOST = 24;
const MOST_SIZE = 3_000_000;

const pages = new Map<string, Kept>();

/** Remembers what can be undone in the page `key` as it is left. */
export function keepUndo(key: string | undefined, state: EditorState, body: string, arrivals: Arrivals<Node>): void {
  if (!key) return;
  pages.delete(key);
  if (Number(undoDepth(state)) + Number(redoDepth(state)) === 0) return;
  pages.set(key, { body, doc: state.doc, history: (state as unknown as Record<string, unknown>)[HISTORY], arrivals });
  let size = 0;
  for (const page of pages.values()) size += page.doc.content.size;
  for (const [oldest, page] of pages) {
    if (pages.size <= MOST && size <= MOST_SIZE) break;
    pages.delete(oldest);
    size -= page.doc.content.size;
  }
}

/** What was kept of the page `key`, if its text is still `body`. It is handed over: two editors never share one history. */
export function takeUndo(key: string | undefined, body: string): Kept | null {
  const page = key ? pages.get(key) : undefined;
  if (!page) return null;
  pages.delete(key!);
  return page.body === body ? page : null;
}

/** Gives a page just loaded its undo back, if it is the same document. */
export function giveUndo(view: EditorView, { doc, history }: Kept): boolean {
  if (!view.state.doc.eq(doc)) return false;
  view.dispatch(view.state.tr.setMeta(HISTORY, { historyState: history, redo: false }).setMeta("addToHistory", false));
  return true;
}

/** Drops all of it: another vault is opened. */
export const forgetUndo = (): void => pages.clear();
