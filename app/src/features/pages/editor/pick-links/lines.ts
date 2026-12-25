// The lines of a page that are a link to a page and can be picked: a page
// block (a link alone in its paragraph, also inside columns, toggles and
// callouts), and an item of a list that starts with a link. Words after the
// link in an item belong to it and go along with it. Whatever would lose
// something is no such line: an item with a to-do's box, or with more blocks
// in it, and a line of text a link is only a part of.

import type { Node, ResolvedPos } from "@milkdown/kit/prose/model";
import type { Selection } from "@milkdown/kit/prose/state";

import { BlockRangeSelection } from "../menus/block-range";
import { isList } from "../menus/units";

export interface PickLine {
  /** Where the link is. */
  pos: number;
  /** The block that holds it alone: its paragraph, or its item in a list. */
  from: number;
  to: number;
  /** The link as written between its brackets. */
  value: string;
  /** What stands after the link in an item, null when nothing does. */
  words: Node | null;
}

/** What holds blocks of a page's own (as in blocks/alone.ts). */
const HOLDERS = new Set(["doc", "toggle", "callout", "columns", "column"]);

const linkIn = (paragraph: Node | null | undefined): Node | null => {
  const link = paragraph?.type.name === "paragraph" ? paragraph.firstChild : null;
  return link?.type.name === "wiki_link" && !link.attrs.embed ? link : null;
};

/** The line `block` is, which stands at `at` in `parent`; null when it is none. */
function lineOf(block: Node, at: number, parent: Node): PickLine | null {
  const item = block.type.name === "list_item";
  if (item ? block.childCount !== 1 || typeof block.attrs.checked === "boolean" : !HOLDERS.has(parent.type.name)) return null;
  const paragraph = item ? block.firstChild! : block;
  const link = linkIn(paragraph);
  if (!link || (!item && paragraph.childCount > 1)) return null;
  const words = paragraph.childCount > 1 ? paragraph.cut(link.nodeSize) : null;
  return { pos: at + (item ? 2 : 1), from: at, to: at + block.nodeSize, value: String(link.attrs.value), words };
}

/** Whether blocks at `$pos` are the page's own: nothing around them but what holds blocks, and lists. */
function own($pos: ResolvedPos): boolean {
  for (let depth = $pos.depth; depth > 0; depth--) {
    const { type } = $pos.node(depth);
    if (!HOLDERS.has(type.name) && type.name !== "list_item" && !isList($pos.node(depth))) return false;
  }
  return true;
}

/** The line the link at `pos` is; null when it is only part of one. */
export function lineAt(doc: Node, pos: number): PickLine | null {
  const link = pos >= 0 && pos < doc.content.size ? doc.nodeAt(pos) : null;
  if (link?.type.name !== "wiki_link") return null;
  const $pos = doc.resolve(pos);
  if ($pos.parentOffset !== 0) return null;
  const depth = $pos.depth - ($pos.depth > 1 && $pos.node($pos.depth - 1).type.name === "list_item" ? 1 : 0);
  const line = lineOf($pos.node(depth), $pos.before(depth), $pos.node(depth - 1));
  return line && own(doc.resolve(line.from)) ? line : null;
}

/** Every line of the page that can be picked, from top to bottom. */
export function pickLines(doc: Node): PickLine[] {
  const found: PickLine[] = [];
  doc.descendants((node, pos, parent) => {
    const item = node.type.name === "list_item";
    const line = parent && (item || node.type.name === "paragraph") ? lineOf(node, pos, parent) : null;
    if (line) found.push(line);
    return !line && (item || isList(node) || HOLDERS.has(node.type.name));
  });
  return found;
}

/** The lines a range of blocks holds, when it holds nothing else: whole lists of such items too. */
export function linesOfSelection(selection: Selection): PickLine[] | null {
  if (!(selection instanceof BlockRangeSelection) || !own(selection.$from)) return null;
  const found: PickLine[] = [];
  const { parent } = selection.$from;
  for (const { node, pos } of selection.blocks()) {
    let whole = true;
    const add = (block: Node, at: number, of: Node) => {
      const line = lineOf(block, at, of);
      if (line) found.push(line);
      else whole = false;
    };
    if (isList(node)) node.forEach((item, offset) => add(item, pos + 1 + offset, node));
    else add(node, pos, parent);
    if (!whole) return null;
  }
  return found.length > 1 ? found : null;
}
