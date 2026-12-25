// The blocks of a page in the order they are seen, for the arrow keys: each
// list item, then the ones nested in it; a toggle, then its lines; the first
// column, then the next. What is folded away is not walked, and a table, a
// quote and code are one stop each.

import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, type EditorState } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";

import { foldAt } from "../blocks/folds";
import { isTitle } from "../blocks/titles";
import { isHidden } from "../sections/api";
import { isTalkComment } from "../talk/model";
import type { BlocksAt } from "./block-range";
import { HOLDERS, isList, type BlockAt } from "./units";

/** Blocks that are walked through but are no stop themselves. */
const FRAMES = new Set(["bullet_list", "ordered_list", "columns"]);
const OPENS = new Set([...FRAMES, "list_item", "column", "toggle", "callout"]);

/** Blocks without text of their own to put a caret in. */
const SOLID = new Set(["hr", "image-block", "math_block", "widget"]);

/** Whether the paragraph is only a page link or an embed, which the page draws as a block. */
export const isLoneLink = (node: Node): boolean => node.type.name === "paragraph" && node.childCount === 1 && node.firstChild!.type.name === "wiki_link";

/** Whether the arrows pick the block as they pass it, rather than going into its text. */
export const isSolid = (node: Node): boolean => SOLID.has(node.type.name) || isLoneLink(node);

/** The stops of the page's block number `index`. A quote opens only for a walk that is already in it (`around`). */
function stopsIn(state: EditorState, view: EditorView | undefined, index: number, around: number): BlockAt[] {
  const { doc } = state;
  const stops: BlockAt[] = [];
  const visit = (node: Node, pos: number, parent: Node, inQuote: boolean) => {
    // A talk's comment is not seen.
    if (isTitle(node) || isTalkComment(node)) return;
    const { name } = node.type;
    const stop = name === "list_item" || ((inQuote || HOLDERS.has(parent.type.name)) && !FRAMES.has(name));
    if (stop && NodeSelection.isSelectable(node)) stops.push({ pos, node });
    const quote = name === "blockquote" && around > pos && around < pos + node.nodeSize;
    if ((!OPENS.has(name) && !quote) || (view && foldAt(pos, view)?.isOpen === false)) return;
    node.forEach((child, offset) => visit(child, pos + 1 + offset, node, quote));
  };
  const pos = doc.resolve(0).posAtIndex(index);
  if (!isHidden(state, pos + 1)) visit(doc.child(index), pos, doc, false);
  return stops;
}

/** The stop nearest to `near` in the direction `dir` for which `fits` is true. */
function find(state: EditorState, view: EditorView | undefined, near: number, dir: -1 | 1, fits: (at: BlockAt) => boolean): BlockAt | null {
  const { doc } = state;
  for (let index = Math.min(doc.resolve(near).index(0), doc.childCount - 1); index >= 0 && index < doc.childCount; index += dir) {
    const stops = stopsIn(state, view, index, near);
    const found = dir > 0 ? stops.find(fits) : stops.findLast(fits);
    if (found) return found;
  }
  return null;
}

/** The block seen above (-1) or below (1) the ones picked; the first line in a toggle or item picked is below it. */
export function blockBeside(state: EditorState, view: EditorView | undefined, picked: BlocksAt, dir: -1 | 1): BlockAt | null {
  const only = picked.count === 1 ? state.doc.nodeAt(picked.from) : null;
  const after = only && !isList(only) && !FRAMES.has(only.type.name) ? picked.from + 1 : picked.to;
  return find(state, view, picked.from, dir, dir > 0 ? (at) => at.pos >= after : (at) => at.pos < picked.from);
}

/** The block that ends before `pos` (-1) or starts at or after it (1). */
export const blockFrom = (state: EditorState, view: EditorView | undefined, pos: number, dir: -1 | 1): BlockAt | null =>
  find(state, view, pos, dir, dir > 0 ? (at) => at.pos >= pos : (at) => at.pos + at.node.nodeSize <= pos);
