// What can be done with a row or a column: the menu of its handle, and the
// "Row" and "Column" entries of the block menu (Ctrl+/ in a cell). It acts on
// the rows or columns the selection is in, so both ways do the same.

import type { EditorState, Transaction } from "@milkdown/kit/prose/state";
import { deleteCellSelection } from "@milkdown/kit/prose/tables";
import type { EditorView } from "@milkdown/kit/prose/view";

import { say } from "../../../../lib/say";
import type { MenuItem, MenuSection } from "../ui/popover";
import type { Align } from "./cells";
import { duplicate, moveTo, pick, remove, type Axis, type Span } from "./edit";
import { alignColumn, columnAlignment, insertColumn, insertRow, tableAround, type InTable } from "./ops";

const ALIGNMENTS: { align: Align; label: string }[] = [
  { align: "left", label: "Left" },
  { align: "center", label: "Centre" },
  { align: "right", label: "Right" },
  { align: null, label: "Default" },
];

/** The choices of "Align column", for the column the selection is in. */
export function alignItems(current: Align | undefined, choose: (align: Align) => void): MenuItem[] {
  return ALIGNMENTS.map(({ align, label }) => ({ key: `align-${align ?? "default"}`, label, active: align === current, onPick: () => choose(align) }));
}

/** The rows or columns the selection is in. */
const spanOf = ({ rect }: InTable, axis: Axis): Span => (axis === "row" ? { from: rect.top, to: rect.bottom } : { from: rect.left, to: rect.right });

type Edit = (state: EditorState, at: InTable, span: Span) => Transaction | null;

function act(view: EditorView, axis: Axis, edit: Edit, said?: string): () => void {
  return () => {
    const at = tableAround(view.state);
    const tr = at && edit(view.state, at, spanOf(at, axis));
    if (!tr) return;
    view.dispatch(tr.scrollIntoView());
    if (said) say(said);
  };
}

/** Empties the cells of whole rows or columns, also when the caret is in one cell of them. */
const clear = (view: EditorView, axis: Axis) => () => {
  const at = tableAround(view.state);
  if (!at) return;
  view.dispatch(pick(view.state.tr, at.pos, axis, spanOf(at, axis)));
  deleteCellSelection(view.state, view.dispatch);
};

/** The menu for the rows or columns the selection is in; empty outside a table. */
export function lineSections(view: EditorView, axis: Axis): MenuSection[] {
  const at = tableAround(view.state);
  if (!at) return [];
  const { from, to } = spanOf(at, axis);
  const row = axis === "row";
  const count = to - from;
  const last = row ? at.rect.map.height : at.rect.map.width;
  const things = count > 1 ? `${count} ${axis}s` : axis;
  const Things = count > 1 ? `${count} ${axis}s` : row ? "Row" : "Column";
  const move = (gap: (span: Span) => number, where: string) => act(view, axis, (state, { pos }, span) => moveTo(state, pos, axis, span, gap(span)), `${Things} moved ${where}`);
  const insert = (command: ReturnType<typeof insertRow>) => () => void command(view.state, view.dispatch);

  const add: MenuItem[] = row
    ? [
        // Nothing stands above the header.
        ...(from > 0 ? [{ key: "insert-above", label: "Insert above", icon: "icon:plus", onPick: insert(insertRow("above")) }] : []),
        { key: "insert-below", label: "Insert below", icon: "icon:plus", onPick: insert(insertRow("below")) },
      ]
    : [
        { key: "insert-left", label: "Insert left", icon: "icon:plus", onPick: insert(insertColumn("left")) },
        { key: "insert-right", label: "Insert right", icon: "icon:plus", onPick: insert(insertColumn("right")) },
      ];
  add.push({ key: "duplicate", label: "Duplicate", icon: "icon:copy", hint: "Ctrl+D", keys: ["Mod-d"], onPick: act(view, axis, (state, { pos }, span) => duplicate(state, pos, axis, span)) });

  const places: MenuItem[] = [];
  // The header stays where it is; a row takes its place by "Use as header row".
  const first = row ? 1 : 0;
  if (from > first) places.push({ key: "move-back", label: row ? "Move up" : "Move left", icon: row ? "icon:chevron-up" : "icon:chevron-left", onPick: move((s) => s.from - 1, row ? "up" : "left") });
  if (from >= first && to < last) places.push({ key: "move-on", label: row ? "Move down" : "Move right", icon: row ? "icon:chevron-down" : "icon:chevron", onPick: move((s) => s.to + 1, row ? "down" : "right") });
  if (row && from > 0 && count === 1) places.push({ key: "use-as-header", label: "Use as header row", icon: "icon:table", onPick: move(() => 0, "to the top, as the header") });
  if (!row) {
    const align = (value: Align) => {
      for (let col = from; col < to; col++) alignColumn(value, col)(view.state, view.dispatch);
    };
    places.push({ key: "align", label: count > 1 ? "Align columns" : "Align column", icon: "icon:text", submenu: () => [{ items: alignItems(columnAlignment(view.state), align) }] });
  }

  return [
    { items: add },
    { items: places },
    {
      items: [
        { key: "clear", label: "Clear contents", icon: "icon:close", hint: "Del", keys: ["Delete", "Backspace"], onPick: clear(view, axis) },
        {
          key: "delete",
          label: `Delete ${things}`,
          icon: "icon:trash",
          danger: true,
          onPick: act(view, axis, (state, { pos, row: r, col }, span) => remove(state, pos, axis, span, row ? col : r), `${Things} deleted`),
        },
      ],
    },
  ];
}
