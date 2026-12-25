// Where a dragged block would land for a pointer at a height on the page: the
// block there is opened up to the line that is meant. Over a toggle's title the
// lower half is the first place inside it, over an item's words the first place
// in its nested list; below the last line inside is the end of it, or beside
// it for a block held left of its insides (units.ts).

import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

import { foldAt } from "../blocks/folds";
import { isTitle } from "../blocks/titles";
import { dropGap, isList, STEP, type BlockAt, type Gap } from "./units";

const OPENS = new Set(["toggle", "callout", "blockquote"]);

/** Where a block's insides start, across the page: a list item's text, past its bullet. */
export function levelOf(view: EditorView, at: BlockAt): number {
  const dom = view.nodeDOM(at.pos);
  if (!(dom instanceof HTMLElement)) return 0;
  const text = at.node.type.name === "list_item" ? dom.querySelector<HTMLElement>(".children") : null;
  return (text ?? dom).getBoundingClientRect().left;
}

export const isFolded = (view: EditorView, at: BlockAt): boolean => foldAt(at.pos, view)?.isOpen === false;

/** The blocks directly in `at` that something can land beside; a list stands for its items. */
function inside(view: EditorView, at: BlockAt): BlockAt[] {
  const item = at.node.type.name === "list_item";
  if ((!item && !OPENS.has(at.node.type.name)) || isFolded(view, at)) return [];
  const found: BlockAt[] = [];
  const add = (node: Node, pos: number) => {
    if (isList(node)) node.forEach((child, offset) => void found.push({ node: child, pos: pos + 1 + offset }));
    else if (!item && !isTitle(node)) found.push({ node, pos });
  };
  at.node.forEach((node, offset) => add(node, at.pos + 1 + offset));
  return found;
}

const rectOf = (view: EditorView, at: BlockAt): DOMRect | null => {
  const dom = view.nodeDOM(at.pos);
  return dom instanceof HTMLElement ? dom.getBoundingClientRect() : null;
};

/** Whether a block has a first line of its own above what is in it. */
const hasLine = ({ node }: BlockAt) => node.type.name === "list_item" || (node.firstChild !== null && isTitle(node.firstChild));

/** The innermost block meant at height `y` in `unit`, and whether it is its lower side. */
function sideAt(view: EditorView, unit: BlockAt, y: number): { unit: BlockAt; after: boolean } {
  const rect = rectOf(view, unit);
  const kids = inside(view, unit);
  const first = kids[0] ? rectOf(view, kids[0]) : null;
  if (!rect || !first) return { unit, after: rect !== null && y > rect.top + rect.height / 2 };
  if (y < first.top) {
    if (hasLine(unit) && y < (rect.top + first.top) / 2) return { unit, after: false };
    return { unit: kids[0]!, after: false };
  }
  // The last one that starts above the pointer.
  const under = kids.findLast((kid) => (rectOf(view, kid)?.top ?? Infinity) <= y) ?? kids[0]!;
  return sideAt(view, under, y);
}

export interface Place extends Gap {
  /** It lands in the item `at`, as the first of a nested list. */
  nested?: boolean;
}

/** The place for a block held with its text at `held` across the page, over `unit` at height `y`. */
export function dropPlace(view: EditorView, unit: BlockAt, y: number, held: number, items: boolean): Place {
  const side = sideAt(view, unit, y);
  // Items held to the right of an item's words go under it.
  if (items && side.after && side.unit.node.type.name === "list_item" && held - levelOf(view, side.unit) >= STEP) {
    return { pos: side.unit.pos + side.unit.node.nodeSize - 1, at: side.unit, after: true, nested: true };
  }
  return dropGap(view.state.doc, side.unit, side.after, (at) => levelOf(view, at) - held);
}

/** The line that shows `place`, on screen: from the level it is at to the end of the text, half-way between two blocks. */
export function lineOf(view: EditorView, place: Place): { left: number; right: number; y: number } | null {
  const { at, after } = place;
  const dom = view.nodeDOM(at.pos);
  const rect = rectOf(view, at);
  const holder = dom instanceof HTMLElement ? dom.parentElement : null;
  if (!rect || !holder) return null;
  const level = levelOf(view, at);
  const $gap = view.state.doc.resolve(after ? at.pos + at.node.nodeSize : at.pos);
  const beside = after ? $gap.nodeAfter : $gap.nodeBefore;
  const other = beside && !place.nested && !isTitle(beside) ? rectOf(view, { node: beside, pos: after ? $gap.pos : $gap.pos - beside.nodeSize }) : null;
  const edge = after ? rect.bottom : rect.top;
  const near = other && other.height > 0 ? (after ? other.top : other.bottom) : edge;
  return {
    // A nested list stands as far in as the item's words do from its bullet.
    left: place.nested ? 2 * level - rect.left : level,
    right: Math.max(rect.right, holder.getBoundingClientRect().right - (Number.parseFloat(getComputedStyle(holder).paddingRight) || 0)),
    y: Math.abs(near - edge) < 40 ? (edge + near) / 2 : edge,
  };
}
