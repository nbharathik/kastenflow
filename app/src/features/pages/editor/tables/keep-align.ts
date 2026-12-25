// Every cell of a column is aligned as its head is. Milkdown's own step for
// this looks up each cell's place in the whole table, for every letter typed
// in it: in a table of 2,000 rows that is most of the wait after a key.

import type { Node } from "@milkdown/kit/prose/model";
import { Plugin, PluginKey, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

/** Aligns the cells of `table`, which stands at `at`, as its first row says. */
function align(state: EditorState, tr: Transaction | null, table: Node, at: number): Transaction | null {
  const head = table.firstChild;
  table.forEach((row, rowAt) => {
    if (row === head) return;
    row.forEach((cell, cellAt, index) => {
      const heading = head?.maybeChild(index);
      if (!heading || cell.type.name !== "table_cell" || cell.attrs.alignment === heading.attrs.alignment) return;
      tr ??= state.tr;
      // The table, the row, and what stands before the cell in it.
      tr.setNodeMarkup(at + 1 + rowAt + 1 + cellAt, undefined, { ...cell.attrs, alignment: heading.attrs.alignment });
    });
  });
  return tr;
}

export const keepAlign = $prose(
  () =>
    new Plugin({
      key: new PluginKey("KASTEN_KEEP_ALIGN"),
      appendTransaction(_trs, was, state) {
        const from = was.doc.content.findDiffStart(state.doc.content);
        const to = from === null ? null : was.doc.content.findDiffEnd(state.doc.content);
        if (from === null || !to) return null;
        let tr: Transaction | null = null;
        state.doc.nodesBetween(from, Math.max(from, to.b), (node, at) => {
          if (node.type.name !== "table") return !node.isTextblock;
          tr = align(state, tr, node, at);
          return false;
        });
        return tr;
      },
    }),
);
