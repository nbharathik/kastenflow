// Changing what stands beside what: a block put beside another, a column added
// or taken away, blocks turned into columns and columns into plain blocks.
// Each is one transaction, so one Undo, and none of them drops a word: what
// was in a column that goes moves into the one beside it. A block keeps its
// node, so that saving finds the bytes it was read from (known-text.ts).

import { Fragment, Slice, type Node } from "@milkdown/kit/prose/model";
import { NodeSelection, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { ReplaceAroundStep } from "@milkdown/kit/prose/transform";

import { blocksIn, selectBlocks, type BlocksAt } from "../menus/block-range";
import { asItemOf, leavingRange } from "../menus/move-block";
import { isList } from "../menus/units";
import { asPercent } from "./drag";
import { formatRatio, parseRatio } from "./serialize";

/** The most columns side by side; more are too narrow to read. */
export const MAX_COLUMNS = 5;
/** Set on a transaction that makes columns where there were none (offer.ts). */
export const COLUMNS_MADE = "KASTEN_COLUMNS_MADE";

export type Side = "left" | "right";
/** Beside what a block goes: the top-level block at `pos`, or a column of the columns block there. */
export interface Beside {
  pos: number;
  column: number | null;
  side: Side;
}

const isBlank = (node: Node) => node.type.name === "paragraph" && node.content.size === 0;
/** A column with nothing in it but a line to type in. */
export const isEmptyColumn = (column: Node) => column.childCount === 1 && isBlank(column.firstChild!);

const ratioOf = (columns: Node) => parseRatio(String(columns.attrs.ratio), columns.childCount);

/** The widths with a column more at `at`: it gets an equal share, the others give of theirs. */
export function ratioWith(parts: readonly number[], at: number): string {
  if (parts.every((p) => p === parts[0])) return "";
  const total = parts.reduce((a, b) => a + b, 0);
  return formatRatio(asPercent([...parts.slice(0, at), total / parts.length, ...parts.slice(at)]));
}

/** The widths without the column at `at`. */
export function ratioWithout(parts: readonly number[], at: number): string {
  const left = parts.filter((_, i) => i !== at);
  return left.length === 0 || left.every((p) => p === left[0]) ? "" : formatRatio(asPercent(left));
}

/** Where column `index` of the columns block at `pos` starts. */
export function columnPos(columns: Node, pos: number, index: number): number {
  let at = pos + 1;
  for (let i = 0; i < index; i++) at += columns.child(i).nodeSize;
  return at;
}

/** The columns block around `pos` and which of its columns that is in; null outside columns. */
export function columnAt(doc: Node, pos: number): { pos: number; node: Node; index: number } | null {
  const $pos = doc.resolve(pos);
  for (let depth = $pos.depth; depth > 0; depth--) {
    if ($pos.node(depth).type.name === "columns") return { pos: $pos.before(depth), node: $pos.node(depth), index: Math.min($pos.index(depth), $pos.node(depth).childCount - 1) };
  }
  const node = doc.nodeAt(pos);
  return node?.type.name === "columns" ? { pos, node, index: node.childCount - 1 } : null;
}

const setRatio = (tr: Transaction, pos: number, ratio: string) => {
  const node = tr.doc.nodeAt(pos)!;
  if (node.attrs.ratio !== ratio) tr.setNodeMarkup(pos, undefined, { ...node.attrs, ratio });
};

/** Takes column `index` away; the last two make plain blocks of what is left. */
function dropColumn(tr: Transaction, pos: number, index: number): void {
  const columns = tr.doc.nodeAt(pos)!;
  const ratio = ratioWithout(ratioOf(columns), index);
  if (columns.childCount > 1) {
    const at = columnPos(columns, pos, index);
    tr.delete(at, at + columns.child(index).nodeSize);
    setRatio(tr, pos, ratio);
  }
  const left = tr.doc.nodeAt(pos)!;
  // The blocks stay in place while the two layers round them go, so what is selected stays so.
  if (left.childCount === 1) tr.step(new ReplaceAroundStep(pos, pos + left.nodeSize, pos + 2, pos + left.nodeSize - 2, Slice.empty, 0, true));
}

/** The column that `range` is all of, by where it starts; null when something stays in it. */
function emptiedColumn(doc: Node, range: BlocksAt): number | null {
  const $from = doc.resolve(range.from);
  for (let depth = $from.depth; depth > 0; depth--) {
    const parent = $from.node(depth);
    if (parent.childCount !== (depth === $from.depth ? range.count : 1)) return null;
    if (parent.type.name === "column") return $from.before(depth);
    // A list goes with its last item; anything else keeps an empty line and stays.
    if (!isList(parent)) return null;
  }
  return null;
}

/** Takes away the column that a move has emptied: `tr` moved the blocks of `range` out of `before`. */
export function tidyColumn(tr: Transaction, before: Node, range: BlocksAt): Transaction {
  const was = emptiedColumn(before, range);
  if (was === null) return tr;
  const at = tr.mapping.map(was);
  const column = tr.doc.nodeAt(at);
  if (column?.type.name !== "column" || !isEmptyColumn(column)) return tr;
  const $at = tr.doc.resolve(at);
  dropColumn(tr, $at.before(), $at.index());
  return tr;
}

/** Selects the blocks that stand where `first` does, by the nodes themselves. */
function selectMoved(tr: Transaction, first: Node, count: number): void {
  let found: number | null = null;
  tr.doc.descendants((node, pos) => {
    if (node === first) found = pos;
    return found === null && !node.isTextblock;
  });
  if (found === null) return;
  const $from = tr.doc.resolve(found);
  const end = $from.posAtIndex(Math.min($from.index() + count, $from.parent.childCount));
  const selection = selectBlocks(tr.doc, found, end);
  if (selection) tr.setSelection(selection);
}

/** The blocks of `range` as they stand in a column: list items in a list of their own. Null when they cannot stand there. */
function fitted(doc: Node, range: BlocksAt): Node[] | null {
  const nodes = blocksIn(doc, range);
  const { parent } = doc.resolve(range.from);
  if (nodes.length === 0 || nodes.some((n) => n.type.name === "columns" || n.type.name === "column")) return null;
  return isList(parent) ? [parent.type.create(null, nodes.map((item) => asItemOf(item, parent.type)))] : nodes;
}

/** Puts the blocks of `range` in a column beside `beside`; null when they cannot stand there, or stand there already. */
export function placeBeside(state: EditorState, range: BlocksAt, beside: Beside): Transaction | null {
  const { doc, schema } = state;
  const { columns, column } = schema.nodes;
  const target = doc.nodeAt(beside.pos);
  const moved = fitted(doc, range);
  if (!columns || !column || !target || !moved || doc.resolve(beside.pos).depth !== 0) return null;
  const inside = range.from >= beside.pos && range.to <= beside.pos + target.nodeSize;
  const emptied = emptiedColumn(doc, range);
  const own = inside && emptied !== null ? doc.resolve(emptied).index() : null;

  const tr = state.tr;
  const leave = () => {
    const gone = leavingRange(doc, range.from, range.to);
    if (gone.fill) tr.replaceWith(gone.from, gone.to, gone.fill);
    else tr.delete(gone.from, gone.to);
  };
  if (target.type === columns) {
    const at = (beside.column ?? (beside.side === "left" ? 0 : target.childCount - 1)) + (beside.side === "right" ? 1 : 0);
    // It is there already.
    if (own !== null && (at === own || at === own + 1)) return null;
    if (target.childCount - (own === null ? 0 : 1) >= MAX_COLUMNS) return null;
    leave();
    const pos = tr.mapping.map(beside.pos, 1);
    const now = tr.doc.nodeAt(pos)!;
    const parts = ratioOf(now);
    tr.insert(columnPos(now, pos, at), column.create(null, moved));
    if (own === null) setRatio(tr, pos, ratioWith(parts, at));
    else {
      // The column itself went: it takes its width with it.
      const taken = [...parts];
      taken.splice(at, 0, parts[own]!);
      setRatio(tr, pos, formatRatio(taken));
    }
  } else {
    // Beside itself, or beside a block that would be gone.
    if (range.from <= beside.pos && range.to >= beside.pos + target.nodeSize) return null;
    if (inside && isList(target) && doc.resolve(range.from).parent === target && range.count === target.childCount) return null;
    leave();
    const pos = tr.mapping.map(beside.pos, 1);
    const stays = tr.doc.nodeAt(pos);
    if (!stays) return null;
    const pair = beside.side === "left" ? [moved, [stays]] : [[stays], moved];
    tr.replaceWith(pos, pos + stays.nodeSize, columns.create({ ratio: "" }, pair.map((nodes) => column.create(null, nodes))));
    tr.setMeta(COLUMNS_MADE, true);
  }
  tidyColumn(tr, doc, range);
  selectMoved(tr, moved[0]!, moved.length);
  return tr.setMeta("uiEvent", "drop");
}

/** The caret in the first line of column `index`. */
function caretIn(tr: Transaction, pos: number, index: number): Transaction {
  const at = columnPos(tr.doc.nodeAt(pos)!, pos, index);
  return tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1))).scrollIntoView();
}

/** An empty column to the right of column `index`, with the caret in it. */
export function addColumn(state: EditorState, pos: number, index: number): Transaction | null {
  const columns = state.doc.nodeAt(pos);
  const { column, paragraph } = state.schema.nodes;
  if (!columns || columns.type.name !== "columns" || columns.childCount >= MAX_COLUMNS) return null;
  const tr = state.tr.insert(columnPos(columns, pos, index + 1), column!.create(null, paragraph!.create()));
  setRatio(tr, pos, ratioWith(ratioOf(columns), index + 1));
  return caretIn(tr, pos, index + 1);
}

/** Takes column `index` away. Its blocks go to the end of the column before it, or for the first one to the start of the next. */
export function removeColumn(state: EditorState, pos: number, index: number): Transaction | null {
  const columns = state.doc.nodeAt(pos);
  if (!columns || columns.type.name !== "columns" || !columns.maybeChild(index)) return null;
  const tr = state.tr;
  if (columns.childCount > 1 && !isEmptyColumn(columns.child(index))) {
    const from = columnPos(columns, pos, index) + 1;
    const { selection } = state;
    const to = index > 0 ? index - 1 : 1;
    const into = columns.child(to);
    const start = columnPos(columns, pos, to) + 1;
    const at = index > 0 ? start + into.content.size : start;
    if (isEmptyColumn(into)) tr.replaceWith(start, start + into.content.size, columns.child(index).content);
    else tr.insert(at, columns.child(index).content);
    // The caret goes with its words.
    if (selection instanceof TextSelection && selection.from >= from && selection.to < from + columns.child(index).content.size) {
      const by = (isEmptyColumn(into) ? start : at) - from;
      tr.setSelection(TextSelection.create(tr.doc, selection.anchor + by, selection.head + by));
    }
  }
  dropColumn(tr, pos, index);
  return tr.scrollIntoView();
}

/** The blocks of all columns as plain blocks, one column after the other. */
export function withoutColumnsAt(state: EditorState, pos: number): Transaction | null {
  const columns = state.doc.nodeAt(pos);
  if (!columns || columns.type.name !== "columns") return null;
  let blocks = Fragment.empty;
  columns.forEach((column) => void (isEmptyColumn(column) || (blocks = blocks.append(column.content))));
  if (blocks.size === 0) blocks = Fragment.from(state.schema.nodes.paragraph!.create());
  const tr = state.tr.replaceWith(pos, pos + columns.nodeSize, blocks);
  return tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1))).scrollIntoView();
}

/** Whether these blocks of the page can become columns. */
export const canBeColumns = (doc: Node, range: BlocksAt): boolean => doc.resolve(range.from).depth === 0 && blocksIn(doc, range).every((n) => n.type.name !== "columns");

/** The blocks of `range` side by side: one gets an empty column beside it, up to four a column each, more go in two halves. */
export function turnIntoColumns(state: EditorState, range: BlocksAt): Transaction | null {
  const { columns, column, paragraph } = state.schema.nodes;
  if (!columns || !column || !paragraph || !canBeColumns(state.doc, range)) return null;
  const nodes = blocksIn(state.doc, range);
  const half = Math.ceil(nodes.length / 2);
  const parts = nodes.length === 1 ? [nodes, [paragraph.create()]] : nodes.length <= 4 ? nodes.map((n) => [n]) : [nodes.slice(0, half), nodes.slice(half)];
  const tr = state.tr.replaceWith(range.from, range.to, columns.create({ ratio: "" }, parts.map((part) => column.create(null, part))));
  tr.setMeta(COLUMNS_MADE, true);
  if (nodes.length === 1) return caretIn(tr, range.from, 1);
  return tr.setSelection(NodeSelection.create(tr.doc, range.from)).scrollIntoView();
}
