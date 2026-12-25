// "Copy link to this block": the block gets a name if it has none, in one step
// of the page's history, and the page, which knows what it is called, copies
// `[[Page#^name]]`. Offered when the page that made the editor hands over how.

import type { EditorView } from "@milkdown/kit/prose/view";

import { canName, named, nameOf } from "../blocks/block-names";
import { currentBlock } from "./block-nav";

type Copy = (name: string) => void;

const copiers = new WeakMap<EditorView, Copy>();

export function setBlockLinkCopier(view: EditorView, copy: Copy | undefined): void {
  if (copy) copiers.set(view, copy);
  else copiers.delete(view);
}

/** Copies the link to the block at `pos`; null when there is no way to, or nothing there to link to. */
export function blockLinkAt(view: EditorView, pos: number): (() => void) | null {
  const copy = copiers.get(view);
  const { doc } = view.state;
  if (!copy || !(canName(doc, pos) && (view.editable || nameOf(doc, pos)))) return null;
  return () => {
    const got = named(view.state, pos);
    if (!got) return;
    if (got.tr) view.dispatch(got.tr);
    copy(got.name);
  };
}

/** The same for the block the caret is in, for its key. */
export function copyLinkHere(view: EditorView): boolean {
  const block = currentBlock(view.state);
  const copy = block && blockLinkAt(view, block.pos);
  copy?.();
  return Boolean(copy);
}
