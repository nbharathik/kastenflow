// "Highlight the selected words" for the palette: the page kept from the web in
// front says how to highlight what is selected in it. It imports almost
// nothing: the palette is on the start-up path and the page editor is not.

import { isShown } from "../../shell/visible-dom";
import { useWorkspace } from "../workspace/store";
import type { Words } from "./anchor";

/** A page that can be highlighted, open in the window. */
export interface Highlighter {
  /** The page's element. */
  dom: HTMLElement;
  /** Its path. */
  path: string;
  /** Highlights the words selected in the page in the colour last used; false when none are. */
  highlight(): Promise<boolean>;
  /** The words selected in the page now; null when none are. */
  words(): Words | null;
  /** Highlights words in a colour, with a comment if given; false when refused. */
  add(words: Words, color: string, comment?: string | null): Promise<boolean>;
  /** Opens a highlight's popup: at the pointer's place in it, or, with none, at the highlight. */
  open(id: string, at?: { x: number; y: number }): void;
  /** The highlight the caret is in, if any. */
  atCaret(): string | null;
  /** Takes back (or does again) the last highlight, when that was the last thing done; false otherwise. */
  undo(way: "undo" | "redo"): boolean;
}

/** The page that holds `node` (the selection bar's items are drawn inside it). */
export function highlighterAt(node: Node | null): Highlighter | null {
  for (const page of open) if (node && page.dom.contains(node)) return page;
  return null;
}

const open = new Set<Highlighter>();

/** Registers a page; returns how to forget it. */
export function registerHighlighter(entry: Highlighter): () => void {
  open.add(entry);
  return () => {
    open.delete(entry);
  };
}

/** Those of `pages` on screen: the focused one's first, then the focused pane's. */
export function inFront<Page extends { dom: HTMLElement }>(pages: Iterable<Page>): Page[] {
  const live = [...pages].filter((h) => h.dom.isConnected && isShown(h.dom));
  const rank = (h: Page) => (h.dom.contains(document.activeElement) ? 0 : h.dom.closest(".kasten-pane.is-focused") ? 1 : 2);
  return live.sort((a, b) => rank(a) - rank(b));
}

/** Highlights the words selected in the page kept from the web that is in front. Says why when it cannot. */
export async function highlightSelection(): Promise<boolean> {
  const pages = inFront(open);
  for (const page of pages) if (await page.highlight()) return true;
  useWorkspace.getState().toast(pages.length === 0 ? "Highlights go on pages kept from the web: open one and select some words" : "Select some words in the page first");
  return false;
}

/** Opens the popup of the highlight the caret is in. Says why when it cannot. */
export function openHighlightHere(): boolean {
  for (const page of inFront(open)) {
    const id = page.atCaret();
    if (!id) continue;
    page.open(id);
    return true;
  }
  useWorkspace.getState().toast("Put the caret in a highlight first");
  return false;
}
