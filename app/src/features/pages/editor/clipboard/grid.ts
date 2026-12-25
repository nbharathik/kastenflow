// Cells pasted into a table: they fill it from the caret's cell on, as in a
// spreadsheet, and the table grows by the rows and columns that are missing.
// A cell of a page holds one line of text, so what is pasted becomes that.

import { Fragment, Slice, type Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import type { EditorView } from "@milkdown/kit/prose/view";
import { CellSelection, isInTable, selectedRect } from "@milkdown/kit/prose/tables";

import { asOneLine } from "./fit";

/** The line of text in each cell, row by row. */
export type Grid = Fragment[][];

const roleOf = (node: Node | null | undefined) => node?.type.spec.tableRole as string | undefined;
const isEmptyLine = (node: Node) => node.type.name === "paragraph" && node.content.size === 0;

/** The cells of `slice` when it is a table, or a part of one, and nothing else. */
export function gridOf(slice: Slice): Grid | null {
  // Cells without a table are none: the editor puts each of several paragraphs into one when it reads them for a cell.
  const [table, ...others] = slice.content.content.filter((node) => !isEmptyLine(node));
  if (roleOf(table) !== "table" || others.length > 0) return null;
  const grid = table!.children.map((row) => row.children.map((cell) => asOneLine(cell.type.schema, new Slice(cell.content, 0, 0), false)));
  // A single row was given an empty one below it to be a table: that must not clear the cells under it.
  while (grid.length > 1 && grid.at(-1)!.every((cell) => cell.size === 0)) grid.pop();
  return grid;
}

/** Puts `grid` into the table around the selection, from the selection's first cell on; the caret goes after the last cell filled. */
export function fillCells(state: EditorState, grid: Grid): Transaction {
  const { table, tableStart, top, left } = selectedRect(state);
  const { table_row, table_cell, table_header, paragraph } = state.schema.nodes;
  const before = table.children;
  const width = Math.max(...before.map((row) => row.childCount), left + Math.max(...grid.map((row) => row.length)));
  const height = Math.max(before.length, top + grid.length);
  const header = before[0]!;
  const rows = Array.from({ length: height }, (_, r) => {
    const row = before[r];
    const cells = Array.from({ length: width }, (_, c) => {
      const old = row?.maybeChild(c);
      const line = grid[r - top]?.[c - left];
      if (old && !line) return old;
      const type = r === 0 ? table_header! : table_cell!;
      return type.create(old?.attrs ?? { alignment: header.maybeChild(c)?.attrs.alignment ?? null }, paragraph!.create(null, line));
    });
    if (row && row.childCount === width && cells.every((cell, c) => cell === row.child(c))) return row;
    return row ? row.copy(Fragment.from(cells)) : table_row!.create(null, cells);
  });
  // Only the rows that change are replaced.
  let first = 0;
  while (first < before.length - 1 && rows[first] === before[first]) first++;
  let kept = 0;
  while (height === before.length && kept < height - first - 1 && rows[height - 1 - kept] === before[height - 1 - kept]) kept++;
  const size = (nodes: readonly Node[]) => nodes.reduce((sum, node) => sum + node.nodeSize, 0);
  const from = tableStart + size(before.slice(0, first));
  const tr = state.tr.replaceWith(from, from + size(before.slice(first, before.length - kept)), rows.slice(first, height - kept));
  const last = top + grid.length - 1;
  const end = tableStart + size(rows.slice(0, last)) + 1 + size(rows[last]!.children.slice(0, left + grid.at(-1)!.length));
  // Before the end of the cell and of the line in it.
  return tr.setSelection(TextSelection.create(tr.doc, end - 2));
}

/** One line of text into every cell picked. */
function fillPicked(state: EditorState, selection: CellSelection, line: Fragment): Transaction {
  const tr = state.tr;
  selection.forEachCell((cell, pos) => {
    const from = tr.mapping.map(pos + 1);
    tr.replaceWith(from, from + cell.content.size, state.schema.nodes.paragraph!.create(null, line));
  });
  return tr.setSelection(CellSelection.create(tr.doc, tr.mapping.map(selection.$anchorCell.pos), tr.mapping.map(selection.$headCell.pos)));
}

/** Stands before the tables' own plugin, which knows no header rows, cuts what is pasted to the cells picked, and
 * spreads the paragraphs of a text over the cells beside. `pasteLine` pastes into the text of one cell. */
export const pasteCells = (pasteLine: (view: EditorView, event: ClipboardEvent, slice: Slice) => boolean) =>
  new Plugin({
    key: new PluginKey("KASTEN_PASTE_CELLS"),
    props: {
      handlePaste(view, event, slice) {
        const { state } = view;
        if (!isInTable(state) || slice.content.size === 0) return false;
        const { selection } = state;
        const grid = gridOf(slice);
        const several = grid !== null && (grid.length > 1 || grid[0]!.length > 1);
        if (!several && !(selection instanceof CellSelection)) return pasteLine(view, event, slice);
        const tr = several ? fillCells(state, grid) : fillPicked(state, selection as CellSelection, asOneLine(state.schema, slice, false));
        view.dispatch(tr.scrollIntoView().setMeta("paste", true).setMeta("uiEvent", "paste"));
        return true;
      },
    },
  });
