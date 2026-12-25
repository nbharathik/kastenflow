// Pasting a block of cells from a spreadsheet (or CSV text) into the table.
// It lands on the active cell: cells fill by their column's type, rows past
// the last become new pages, and all of it is ONE batch: one commit, one
// Undo. Values that do not fit are left out and named; calculated, linked and
// read-only columns are skipped. A paste too big for one batch, or one that
// would make more than a few new pages, asks first.

import { useCallback, type ClipboardEvent } from "react";

import type { BatchChange } from "../../../../lib/vault/batch-types";
import type { NoteMeta, TagSchema, TagView } from "../../../../lib/vault/types";
import { useWorkspace } from "../../../workspace/store";
import { runAll, tellAll } from "../../../pick/run-all";
import { useNoteHome } from "../../home";
import type { Column } from "./columns";
import { runAndTell } from "./bulk-run";
import { useLatest } from "./context";
import { parsePasted } from "./paste-parse";
import { addQuestion, ASK_ABOVE_NEW, cutQuestion, MAX_PASTE_ROWS, pasteNotice, planPaste, type PastePlan } from "./paste-plan";
import { prefill } from "./prefill";
import { isRange, type Box } from "./ranges";

interface Args {
  tag: string;
  view: TagView;
  schema: TagSchema | null;
  columns: readonly Column[];
  rows: readonly NoteMeta[];
  /** The cells picked, if any: the paste starts at the first, and one value fills them all. */
  box: Box | null;
  /** A cell is being edited: the editor takes the paste. */
  editing: boolean;
  /** Makes rows for a table that is not one tag's; such a table cannot add rows by pasting. */
  add?: unknown;
}

const pathsOf = (changes: readonly BatchChange[]) => changes.flatMap((c) => (typeof c.path === "string" ? [c.path] : []));

async function execute(plan: PastePlan): Promise<void> {
  const rows = plan.touched + plan.added;
  await runAndTell(plan.changes, `Paste ${rows.toLocaleString()} ${rows === 1 ? "row" : "rows"} into a table`, pathsOf(plan.changes), pasteNotice(plan), "Took back the paste");
}

/** One value into every cell of a range, all as one change; titles keep theirs. */
async function fillRange(value: string, box: Box, { tag, columns, rows, home }: Pick<Args, "tag" | "columns" | "rows"> & { home: ReturnType<typeof useNoteHome> }): Promise<void> {
  const left = Math.max(1, box.left);
  if (left > box.right) return useWorkspace.getState().toast("One value cannot be the title of several rows.");
  const line = Array.from({ length: box.right - left + 1 }, () => value);
  const high = Math.min(box.bottom - box.top + 1, MAX_PASTE_ROWS);
  const plan = planPaste({ grid: Array.from({ length: high }, () => line), at: { row: box.top, col: left }, columns, notes: rows, tag, fill: {}, home, canAdd: false, maxChanges: MAX_PASTE_ROWS });
  if (plan.changes.length === 0) return useWorkspace.getState().toast(pasteNotice(plan));
  const ran = await runAll(plan.changes, { reason: `Paste one value into ${high.toLocaleString()} rows of a table` });
  tellAll(ran, { noun: "row", did: (what) => `Pasted into ${what}`, undone: "Took back the paste" });
}

export function usePaste(args: Args): (event: ClipboardEvent<HTMLElement>) => void {
  const home = useNoteHome();
  const latest = useLatest({ ...args, home });
  return useCallback(
    (event) => {
      const { tag, view, schema, columns, rows, box, editing, add, home } = latest.current;
      // An open editor, or anything but the grid itself, takes its own paste.
      if (event.target !== event.currentTarget || editing) return;
      const grid = parsePasted(event.clipboardData.getData("text/plain"));
      if (grid.length === 0) return;
      event.preventDefault();
      const toast = useWorkspace.getState().toast;
      if (!box) return toast("Click the cell where the pasted cells should start, then paste.");
      if (isRange(box) && grid.length === 1 && grid[0]!.length === 1) return void fillRange(grid[0]![0]!, box, { tag, columns, rows, home });
      const at = { row: box.top, col: box.left };
      const fill = view.filter_mode === "any" || add ? {} : prefill(view.filter, schema);
      const plan = planPaste({ grid, at, columns, notes: rows, tag, fill, home, canAdd: !add });
      if (plan.refused) return toast(plan.refused);
      if (plan.changes.length === 0) return toast(pasteNotice(plan));
      if (plan.cutRows > 0) return toast(cutQuestion(plan), { label: `Paste the first ${plan.keptRows.toLocaleString()}`, run: () => void execute(plan) });
      if (plan.added > ASK_ABOVE_NEW) return toast(addQuestion(plan), { label: `Make ${plan.added.toLocaleString()} pages`, run: () => void execute(plan) });
      void execute(plan);
    },
    [latest],
  );
}
