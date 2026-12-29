// What is done with the cells picked: copied and cut to the clipboard, cleared,
// and filled down. A clear or a fill is one change with one Undo, however many
// cells it reaches.

import { useEffect, useMemo, type RefObject } from "react";

import { typingIn } from "../../../../lib/keys";
import type { BatchChange } from "../../../../lib/vault/batch-types";
import type { NoteMeta } from "../../../../lib/vault/types";
import { runAll, tellAll } from "../../../pick/run-all";
import { useWorkspace } from "../../../workspace/store";
import type { Column } from "./columns";
import { useLatest } from "./context";
import { clearChanges, copyCells, fillChanges, fillDownFrom, toHtml, toTsv, type Box } from "./ranges";
import type { Grid } from "./useGrid";

export interface RangeActions {
  /** Clears the properties in the cells picked. */
  clear(): void;
  /** Fills the rows below the cells picked, down to row `to`. */
  fillTo(to: number): void;
  /** Ctrl+D: a range from its first row, one cell from the one above. */
  fillDown(): void;
}

async function change(changes: BatchChange[], reason: string, did: string, undone: string): Promise<void> {
  if (changes.length === 0) return;
  tellAll(await runAll(changes, { reason }), { noun: "row", did: (what) => `${did} ${what}`, undone });
}

const rowsWord = (n: number) => `${n.toLocaleString()} ${n === 1 ? "row" : "rows"}`;

export function useRange(scroller: RefObject<HTMLElement | null>, grid: Grid, rows: readonly NoteMeta[], columns: readonly Column[]): RangeActions {
  const latest = useLatest({ grid, rows, columns });

  const actions = useMemo<RangeActions>(() => {
    const fill = (box: Box, to: number) => {
      const { rows, columns } = latest.current;
      const changes = fillChanges(box, to, rows, columns);
      void change(changes, `Fill ${rowsWord(changes.length)} of a table`, "Filled", "Took back the fill");
    };
    return {
      clear() {
        const { grid, rows, columns } = latest.current;
        if (!grid.box) return;
        const changes = clearChanges(grid.box, rows, columns);
        void change(changes, `Clear cells in ${rowsWord(changes.length)} of a table`, "Cleared cells in", "Put the cells back");
      },
      fillTo(to) {
        const { grid } = latest.current;
        if (!grid.at || !grid.box) return;
        fill(grid.box, to);
        // What was filled is picked with what it came from.
        const { box } = grid;
        grid.select({ row: box.top, col: box.left });
        grid.extendTo({ row: to, col: box.right });
      },
      fillDown() {
        const from = latest.current.grid.box && fillDownFrom(latest.current.grid.box);
        if (from) fill(from.box, from.to);
      },
    };
  }, [latest]);

  // The clipboard's events come to what the selected text is in, which need not
  // be the table that has the keys: so they are heard on the document.
  useEffect(() => {
    const ours = (event: Event) => {
      const el = scroller.current;
      const { box, editing } = latest.current.grid;
      return el !== null && box !== null && !editing && !event.defaultPrevented && !typingIn(event.target as Element) && document.activeElement === el;
    };
    const copy = (event: ClipboardEvent) => {
      if (!ours(event) || !event.clipboardData) return;
      const { grid, rows, columns } = latest.current;
      const cells = copyCells(grid.box!, rows, columns, useWorkspace.getState().notes);
      event.clipboardData.setData("text/plain", toTsv(cells));
      event.clipboardData.setData("text/html", toHtml(cells));
      event.preventDefault();
      if (event.type === "cut") actions.clear();
    };
    // WebKit only copies without selected text when this is taken first.
    const may = (event: Event) => ours(event) && event.preventDefault();
    document.addEventListener("copy", copy);
    document.addEventListener("cut", copy);
    document.addEventListener("beforecopy", may);
    document.addEventListener("beforecut", may);
    return () => {
      document.removeEventListener("copy", copy);
      document.removeEventListener("cut", copy);
      document.removeEventListener("beforecopy", may);
      document.removeEventListener("beforecut", may);
    };
  }, [scroller, latest, actions]);

  return actions;
}
