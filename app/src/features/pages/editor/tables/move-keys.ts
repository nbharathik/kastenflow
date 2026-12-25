// Alt+Shift and an arrow move the row or column the caret is in, or the ones
// picked: the keyboard way of dragging them by their handle. The header stays
// where it is, and at the table's edge nothing happens. The whole table moves
// once Escape has picked it, as any block does.

import { NodeSelection, TextSelection, type Command } from "@milkdown/kit/prose/state";
import { CellSelection } from "@milkdown/kit/prose/tables";

import { moveTo, type Axis } from "./edit";
import { caretIn, tableAround } from "./ops";

/** Moves the rows or columns the selection is in by one, up or left (-1), down or right (1). */
export function moveLine(axis: Axis, dir: -1 | 1): Command {
  return (state, dispatch) => {
    const { selection } = state;
    const at = selection instanceof NodeSelection ? null : tableAround(state);
    if (!at) return false;
    const { rect, pos } = at;
    const row = axis === "row";
    const span = row ? { from: rect.top, to: rect.bottom } : { from: rect.left, to: rect.right };
    const last = row ? rect.map.height : rect.map.width;
    if (row && span.from === 0) return true;
    if (dir < 0 ? span.from <= (row ? 1 : 0) : span.to >= last) return true;
    const tr = moveTo(state, pos, axis, span, dir < 0 ? span.from - 1 : span.to + 1);
    if (!tr || !dispatch) return true;
    if (!(selection instanceof CellSelection)) {
      // The caret stays at the letter it was at.
      caretIn(tr, pos, rect.top + (row ? dir : 0), rect.left + (row ? 0 : dir));
      const end = tr.selection.from;
      const back = (offset: number) => tr.doc.resolve(end - (selection.$from.parent.content.size - offset));
      if (selection.$from.sameParent(selection.$to)) tr.setSelection(TextSelection.between(back(selection.$from.parentOffset), back(selection.$to.parentOffset)));
    }
    dispatch(tr.scrollIntoView());
    return true;
  };
}

/** Up and Down are with the page's keys (menus/keymap.ts), which come first. */
const MOVES: Readonly<Record<string, Command>> = {
  ArrowLeft: moveLine("column", -1),
  ArrowRight: moveLine("column", 1),
};

const mac = () => typeof navigator !== "undefined" && /mac/i.test(navigator.platform);

/** What an arrow sideways with Alt+Shift does. On a Mac those keys pick a word in text, so there they move only picked cells. */
export const moveKey = (key: string, picked: boolean): Command | undefined => (mac() && !picked ? undefined : MOVES[key]);
