// Keys in a table. Tab and Shift+Tab go from cell to cell with the caret after
// the words there, so that what is typed next adds to them; Tab in the very last
// cell adds a row, so a table can be filled in without leaving the keyboard. Enter
// goes one cell down, and from the last row out of the table, as the editor's own
// key does. Backspace and Delete stop at the cell's edge. Alt+Shift and an arrow
// move the row or column (move-keys.ts).

import { Plugin, PluginKey, TextSelection, type EditorState, type Transaction } from "@milkdown/kit/prose/state";
import { CellSelection } from "@milkdown/kit/prose/tables";
import { $prose } from "@milkdown/kit/utils";

import { moveKey } from "./move-keys";
import { caretIn, tableAround, tabPastEnd } from "./ops";

type Dispatch = (tr: Transaction) => void;

function goTo(state: EditorState, dispatch: Dispatch, step: "next" | "back" | "down"): boolean {
  const at = tableAround(state);
  if (!at) return false;
  const { rect, pos } = at;
  const { width, height } = rect.map;
  // With several cells picked, on from the last of them, or back from the first.
  const cell = step === "next" ? (rect.bottom - 1) * width + rect.right : rect.top * width + rect.left + (step === "back" ? -1 : width);
  if (step === "down" && cell >= width * height) return false;
  if (cell >= 0 && cell < width * height) dispatch(caretIn(state.tr, pos, Math.floor(cell / width), cell % width).scrollIntoView());
  return true;
}

function intoPicked(state: EditorState, dispatch: Dispatch): boolean {
  const at = tableAround(state);
  if (at) dispatch(caretIn(state.tr, at.pos, at.row, at.col).scrollIntoView());
  return at !== null;
}

/** What `key` does with the caret in a cell or cells picked; false leaves it to the editor. */
export function tableKey(state: EditorState, dispatch: Dispatch, key: string, shift = false): boolean {
  const { selection } = state;
  const picked = selection instanceof CellSelection;
  if (!picked && !(selection instanceof TextSelection)) return false;
  if (key === "Tab" && !shift && tabPastEnd(state, dispatch)) return true;
  if (key === "Tab") return goTo(state, dispatch, shift ? "back" : "next");
  if (shift) return false;
  // Enter goes into the first of the picked cells, as it does into a picked block.
  if (picked) return key === "Enter" && intoPicked(state, dispatch);
  if (key === "Enter") return goTo(state, dispatch, "down");
  if (!selection.empty || tableAround(state) === null) return false;
  const { $from } = selection;
  return (key === "Backspace" && $from.parentOffset === 0) || (key === "Delete" && $from.parentOffset === $from.parent.content.size);
}

export const tableKeys = $prose(
  () =>
    new Plugin({
      key: new PluginKey("KASTEN_TABLE_KEYS"),
      props: {
        handleKeyDown(view, event) {
          if (event.ctrlKey || event.metaKey) return false;
          if (!event.altKey) return tableKey(view.state, view.dispatch, event.key, event.shiftKey);
          if (!event.shiftKey || !view.editable) return false;
          return moveKey(event.key, view.state.selection instanceof CellSelection)?.(view.state, view.dispatch) ?? false;
        },
      },
    }),
);
