// Putting rows in order by hand: a drag by the grip, or Alt+↑/↓ on the active
// row; picked rows go together. The new order of the whole database is kept in the view (`order`, by
// note id) with ONE batch: one commit, one Undo in the notice. It shows at
// once and is read again from the vault; if the core refuses, the old order
// comes back with one plain sentence. Only while the view has no sort.

import { useCallback, useMemo } from "react";

import { viewOrder } from "../../../../lib/vault/batch-changes";
import type { NoteMeta, TagSchema, TagView } from "../../../../lib/vault/types";
import { titleOf } from "../../../workspace/names";
import { useWorkspace } from "../../../workspace/store";
import { applyView, notesWith } from "../../model";
import { useTags } from "../../store";
import type { ViewSource } from "../types";
import { runAndTell } from "./bulk-run";
import { useLatest } from "./context";
import { gatheredAt, idsAfter, MAX_ORDER, movedBy } from "./manual-order";

/** The view's order shown at once, before the core has written it. */
function showOrder(tag: string, viewName: string, order: string[]): void {
  useTags.setState((s) => ({
    schemas: s.schemas?.map((schema) => (schema.name.toLowerCase() === tag.toLowerCase() ? { ...schema, views: schema.views.map((v) => (v.name === viewName ? { ...v, order } : v)) } : schema)) ?? null,
  }));
}

export interface ManualOrder {
  /** Moves the rows one place up (-1) or down (1); several come together. */
  move(paths: readonly string[], by: -1 | 1): void;
  /** Drops the dragged rows before or after another. */
  dropRows(dragged: readonly string[], over: string, after: boolean): void;
}

export function useManualOrder(tag: string, view: TagView, schema: TagSchema | null, rows: readonly NoteMeta[], own?: Pick<ViewSource, "reorder" | "pool">): ManualOrder {
  const latest = useLatest({ tag, view, schema, rows, own });

  const place = useCallback(
    async (next: readonly NoteMeta[] | null, moved: readonly string[]) => {
      const { tag, view, schema, rows, own } = latest.current;
      const toast = useWorkspace.getState().toast;
      if (!next) return;
      if (own?.reorder) {
        // A source with an order of its own keeps it itself, by path; pages a filter hides keep their places.
        const byPath = (list: readonly NoteMeta[]) => list.map((n) => ({ ...n, id: n.path }));
        const paths = idsAfter(byPath(own.pool ?? rows), byPath(rows), byPath(next));
        if (paths) own.reorder(paths);
        else toast(`Up to ${MAX_ORDER.toLocaleString()} pages can be put in order by hand.`);
        return;
      }
      if (rows.some((n) => !n.id)) return toast("Some of these pages have no id yet, so the rows cannot be put in order by hand here.");
      // Every note of the database in its order now, filters aside, so a hidden row keeps its place.
      const pool = applyView(notesWith(useWorkspace.getState().notes, tag), { ...view, filter: [] }, schema);
      const ids = idsAfter(pool, rows, next);
      if (!ids) return toast(`A table can keep up to ${MAX_ORDER.toLocaleString()} rows in order by hand.`);
      showOrder(tag, view.name, ids);
      const only = moved.length === 1 ? rows.find((n) => n.path === moved[0]) : undefined;
      const ok = await runAndTell([viewOrder(tag, view.name, ids)], `Reorder the rows of ${view.name}`, [], only ? `Moved “${titleOf(only)}”` : `Moved ${moved.length} pages`, only ? "Put the row back" : "Put the rows back");
      if (!ok) await useTags.getState().load();
    },
    [latest],
  );

  return useMemo<ManualOrder>(
    () => ({
      move: (paths, by) => void place(movedBy(latest.current.rows, new Set(paths), by), paths),
      dropRows: (dragged, over, after) => void place(gatheredAt(latest.current.rows, new Set(dragged), over, after), dragged),
    }),
    [latest, place],
  );
}
