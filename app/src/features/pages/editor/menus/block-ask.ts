// "Ask AI" in the block menu: the editor does not know which page it holds, so the page that made it hands over
// what asking does (it opens that page's AI panel with the block as context), and the menu offers the entry only
// when there is something to hand it to.

import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

/** What a block hands the page: its words, and the heading it sits under. */
export interface BlockSpot {
  text: string;
  heading?: string;
}

const askers = new WeakMap<EditorView, (spot: BlockSpot) => void>();

export function setBlockAsker(view: EditorView, ask: ((spot: BlockSpot) => void) | undefined): void {
  if (ask) askers.set(view, ask);
  else askers.delete(view);
}

export const blockAskerFor = (view: EditorView): ((spot: BlockSpot) => void) | undefined => askers.get(view);

/** The words of the top-level block at `pos` (a line between its parts), and the heading above it; none when the block holds no words. */
export function spotOf(doc: Node, pos: number): BlockSpot | null {
  const node = doc.nodeAt(pos);
  if (!node) return null;
  const text = node.textBetween(0, node.content.size, "\n", "\n").trim();
  if (text === "") return null;
  let heading: string | undefined;
  doc.forEach((child, offset) => {
    if (offset < pos && child.type.name === "heading" && child.textContent.trim() !== "") heading = child.textContent.trim();
  });
  return { text, ...(heading ? { heading } : {}) };
}
