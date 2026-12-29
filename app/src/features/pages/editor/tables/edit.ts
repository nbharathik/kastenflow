// Whole rows and columns of a table, moved, copied, added and taken out. Each
// edit is one step on the rows that change, so one undo gives the same table
// back, and rows left alone keep their bytes in the file (patch.ts).
//
// The first row of a Markdown table is always its header: a row that comes
// first becomes one, and the row it pushes down becomes an ordinary row. A
// table also has at least one row under its header.

import { Fragment, type Node, type Schema } from "@milkdown/kit/prose/model";
import type { EditorState, Transaction } from "@milkdown/kit/prose/state";
import { CellSelection } from "@milkdown/kit/prose/tables";

import type { Align } from "./cells";
import { caretIn } from "./ops";

/** Rows or columns from `from` up to, not including, `to`. */
export interface Span {
  from: number;
  to: number;
}

export type Axis = "row" | "column";

/** `list` with `span` put before what was at `gap`; the same list when it would stay where it is. */
export function moved<T>(list: readonly T[], { from, to }: Span, gap: number): T[] {
  if (gap >= from && gap <= to) return [...list];
  const held = list.slice(from, to);
  const at = gap > to ? gap - (to - from) : gap;
  const rest = [...list.slice(0, from), ...list.slice(to)];
  return [...rest.slice(0, at), ...held, ...rest.slice(at)];
}

const childrenOf = (node: Node): Node[] => Array.from({ length: node.childCount }, (_, i) => node.child(i));

function emptyCell(schema: Schema, header: boolean, alignment: Align): Node {
  return schema.nodes[header ? "table_header" : "table_cell"]!.createAndFill({ alignment })!;
}

/** `row` as a header row or an ordinary one; the same row when it is one already. */
function rowAs(row: Node, header: boolean): Node {
  const { nodes } = row.type.schema;
  const type = nodes[header ? "table_header_row" : "table_row"]!;
  if (row.type === type) return row;
  const cell = nodes[header ? "table_header" : "table_cell"]!;
  return type.create(null, childrenOf(row).map((c) => cell.create(c.attrs, c.content, c.marks)));
}

const alignments = (table: Node): Align[] => childrenOf(table.firstChild!).map((cell) => cell.attrs.alignment as Align);

function emptyRow(schema: Schema, header: boolean, aligns: readonly Align[]): Node {
  const type = schema.nodes[header ? "table_header_row" : "table_row"]!;
  return type.create(null, aligns.map((align) => emptyCell(schema, header, align)));
}

/** Puts `next` in place of the table's rows, touching only those from the first that differs to the last. */
function putRows(state: EditorState, pos: number, next: readonly Node[]): Transaction | null {
  const table = state.doc.nodeAt(pos)!;
  const schema = state.schema;
  const rows = next.map((row, i) => rowAs(row, i === 0));
  if (rows.length === 1) rows.push(emptyRow(schema, false, alignments(table)));
  const old = childrenOf(table);
  let head = 0;
  while (head < old.length && head < rows.length && old[head] === rows[head]) head++;
  let tail = 0;
  while (tail < old.length - head && tail < rows.length - head && old[old.length - 1 - tail] === rows[rows.length - 1 - tail]) tail++;
  if (head === old.length && head === rows.length) return null;
  const size = (list: readonly Node[]) => list.reduce((sum, row) => sum + row.nodeSize, 0);
  const from = pos + 1 + size(old.slice(0, head));
  const to = from + size(old.slice(head, old.length - tail));
  return state.tr.replaceWith(from, to, rows.slice(head, rows.length - tail));
}

/** The table at `pos` with the cells of every row put through `change`. */
function putColumns(state: EditorState, pos: number, change: (cells: Node[], header: boolean) => Node[]): Transaction | null {
  const table = state.doc.nodeAt(pos)!;
  const aligns = alignments(table);
  const rows = childrenOf(table).map((row, r) => {
    const cells = childrenOf(row);
    // A short row is filled up first, so that every column is where it is in the header.
    while (cells.length < aligns.length) cells.push(emptyCell(state.schema, r === 0, aligns[cells.length]!));
    return row.copy(Fragment.from(change(cells, r === 0)));
  });
  return putRows(state, pos, rows);
}

/** Selects whole rows or columns of the table at `pos`, as one area. */
export function pick(tr: Transaction, pos: number, axis: Axis, { from, to }: Span): Transaction {
  const table = tr.doc.nodeAt(pos)!;
  const start = (row: number, col: number): number => {
    let at = pos + 1;
    for (let r = 0; r < row; r++) at += table.child(r).nodeSize;
    const cells = table.child(row);
    at += 1;
    for (let c = 0; c < Math.min(col, cells.childCount - 1); c++) at += cells.child(c).nodeSize;
    return at;
  };
  const last = { row: table.childCount - 1, col: table.firstChild!.childCount - 1 };
  const [a, b] = axis === "row" ? [start(from, 0), start(to - 1, last.col)] : [start(0, from), start(last.row, to - 1)];
  return tr.setSelection(CellSelection.create(tr.doc, a, b));
}

/** Moves rows or columns to the gap before `gap`, and leaves them selected. */
export function moveTo(state: EditorState, pos: number, axis: Axis, span: Span, gap: number): Transaction | null {
  if (gap >= span.from && gap <= span.to) return null;
  const tr = axis === "row" ? putRows(state, pos, moved(childrenOf(state.doc.nodeAt(pos)!), span, gap)) : putColumns(state, pos, (cells) => moved(cells, span, gap));
  const count = span.to - span.from;
  const from = gap > span.to ? gap - count : gap;
  return tr && pick(tr, pos, axis, { from, to: from + count });
}

/** A copy of the rows or columns right after them, selected. */
export function duplicate(state: EditorState, pos: number, axis: Axis, span: Span): Transaction | null {
  const doubled = (list: Node[]) => [...list.slice(0, span.to), ...list.slice(span.from, span.to), ...list.slice(span.to)];
  const tr = axis === "row" ? putRows(state, pos, doubled(childrenOf(state.doc.nodeAt(pos)!))) : putColumns(state, pos, doubled);
  return tr && pick(tr, pos, axis, { from: span.to, to: span.to * 2 - span.from });
}

/** Takes the rows or columns out; the table goes with the last of them. The caret stays near, in column or row `beside`. */
export function remove(state: EditorState, pos: number, axis: Axis, span: Span, beside = 0): Transaction | null {
  const table = state.doc.nodeAt(pos)!;
  const count = axis === "row" ? table.childCount : table.firstChild!.childCount;
  if (span.to - span.from >= count) return state.tr.delete(pos, pos + table.nodeSize);
  const without = (list: Node[]) => [...list.slice(0, span.from), ...list.slice(span.to)];
  const tr = axis === "row" ? putRows(state, pos, without(childrenOf(table))) : putColumns(state, pos, without);
  if (!tr) return null;
  const near = Math.min(span.from, count - (span.to - span.from) - 1);
  return axis === "row" ? caretIn(tr, pos, near, beside) : caretIn(tr, pos, beside, near);
}

/** An empty row or column at the table's end, with the caret in it. */
export function append(state: EditorState, pos: number, axis: Axis): Transaction | null {
  const table = state.doc.nodeAt(pos)!;
  const { schema } = state;
  if (axis === "row") {
    const tr = putRows(state, pos, [...childrenOf(table), emptyRow(schema, false, alignments(table))]);
    return tr && caretIn(tr, pos, table.childCount, 0);
  }
  const align = alignments(table).at(-1) ?? null;
  const tr = putColumns(state, pos, (cells, header) => [...cells, emptyCell(schema, header, align)]);
  return tr && caretIn(tr, pos, 0, table.firstChild!.childCount);
}
