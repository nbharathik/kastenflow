// Moving several blocks at once to a place between blocks, as a drag by the
// handle does with a range selected: one transaction, and the blocks keep what
// they hold. They are fitted to where they land as one block is (move-block.ts):
// list items among list items stay items, outside a list they become a list of
// their own, and what they leave behind stays valid.

import type { Node } from "@milkdown/kit/prose/model";
import { NodeSelection, type EditorState, type Selection, type Transaction } from "@milkdown/kit/prose/state";

import { isTalkComment } from "../talk/model";
import { besideRiders, putRiders, ridersOf, takeRiders } from "../talk/riders";
import { selectBlocks, type BlocksAt } from "./block-range";
import { asItemOf, dropBlankLine, landing, leavingRange, listBeside, moveBlockTo } from "./move-block";
import { isList } from "./units";

/**
 * Moves the sibling blocks `range` to `to`, a position between blocks;
 * null when they cannot go there or would not move (a drop on or inside
 * themselves). The blocks moved are what is selected after.
 */
export function moveBlocksTo(state: EditorState, range: BlocksAt, to: number): Transaction | null {
  const { doc } = state;
  if (range.count === 1) {
    const node = doc.nodeAt(range.from);
    return node ? moveBlockTo(state, { pos: range.from, node }, to) : null;
  }
  if (to >= range.from && to <= range.to) return null;
  const target = besideRiders(doc, to);
  const $from = doc.resolve(range.from);
  const parent = $from.parent;
  const nodes: Node[] = [];
  const inside = doc.resolve(target).depth > 0;
  // A talk's comments mean nothing inside another block, where they would show.
  for (let i = $from.index(); i < $from.index() + range.count; i++) if (!inside || !isTalkComment(parent.child(i))) nodes.push(parent.child(i));
  if (nodes.length === 0) return null;
  const list = isList(parent) ? parent.type : null;
  const schema = doc.type.schema.nodes;
  const tr = state.tr;
  const gone = leavingRange(doc, range.from, range.to);
  const riders = ridersOf(doc, gone.from, gone.to);
  if (target >= riders.from && target <= riders.to && riders.to - riders.from > gone.to - gone.from) return null;
  if (gone.fill) tr.replaceWith(gone.from, gone.to, gone.fill);
  else tr.delete(gone.from, gone.to);
  takeRiders(tr, riders, gone.from, gone.to);
  let at = tr.mapping.map(target);

  /** What went in: where the first starts, where the last ends. */
  let placed: { from: number; to: number } | null = null;
  const put = (pos: number, node: Node | readonly Node[]) => {
    const all = Array.isArray(node) ? (node as readonly Node[]) : [node as Node];
    tr.insert(pos, all as Node[]);
    const end = pos + all.reduce((sum, n) => sum + n.nodeSize, 0);
    placed = { from: placed?.from ?? pos, to: end };
    return end;
  };

  if (nodes.every((node) => node.type === schema.list_item)) {
    const $at = tr.doc.resolve(at);
    const index = $at.index();
    if ($at.parent.canReplaceWith(index, index, schema.list_item!)) {
      // Among the items of a list, they are items with its marker.
      const into = isList($at.parent) ? $at.parent.type : null;
      put(at, into ? nodes.map((item) => asItemOf(item, into)) : nodes);
    } else {
      // Anywhere else they make a list of their own.
      const kind = list ?? schema.bullet_list!;
      const items = nodes.map((item) => asItemOf(item, kind));
      const beside = listBeside(tr.doc, at, kind);
      const wrapped = kind.create(null, items);
      const land = beside === null ? landing(tr.doc, at, wrapped, null) : null;
      if (beside !== null) put(beside, items);
      else if (!land) return null;
      else {
        if (land.split) tr.split(land.pos);
        put(land.split ? land.pos + 1 : land.pos, land.node);
      }
    }
  } else {
    for (const node of nodes) {
      const land = landing(tr.doc, at, node, list);
      if (!land) return null;
      if (land.split) tr.split(land.pos);
      at = put(land.split ? land.pos + 1 : land.pos, land.node);
    }
  }

  const landed = placed as { from: number; to: number } | null;
  if (landed) {
    const by = putRiders(tr, riders, landed.from, landed.to);
    landed.from += by;
    landed.to += by;
    const steps = tr.steps.length;
    if (doc.resolve(target).parent !== parent) dropBlankLine(tr, landed.from, tr.doc.resolve(landed.to).index() - tr.doc.resolve(landed.from).index());
    const after = tr.mapping.slice(steps);
    const moved = { from: after.map(landed.from), to: after.map(landed.to, -1) };
    // Siblings are selected as a range; a lone block, or ones split apart by the landing, as the first.
    let selection: Selection | null = selectBlocks(tr.doc, moved.from, moved.to);
    if (!selection) {
      const first = tr.doc.nodeAt(moved.from);
      selection = first && NodeSelection.isSelectable(first) ? NodeSelection.create(tr.doc, moved.from) : null;
    }
    if (selection) tr.setSelection(selection);
  }
  return tr.setMeta("uiEvent", "drop");
}
