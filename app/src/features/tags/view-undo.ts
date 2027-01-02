// Saving a tag's views so that the last change can be taken back: a view that
// was deleted comes back from its notice, and a filter, a sort or a column
// from Ctrl+Z. How wide a column is, is no step: nobody undoes a drag of a
// line, and it would bury the step before it.

import type { TagView } from "../../lib/vault/types";
import { schemaOf } from "../panel/properties/schemas";
import { useWorkspace } from "../workspace/store";
import type { UndoNotice } from "../workspace/notices";
import { remember } from "../workspace/undo";
import { useTags } from "./store";

type Views = readonly Record<string, unknown>[];

const viewsNow = (tag: string): Views => schemaOf(useTags.getState().schemas, tag)?.views ?? [];
const same = (a: Views, b: Views) => JSON.stringify(a) === JSON.stringify(b);

/** How a change of the views is told. */
export interface Told {
  /** What was done: "Deleted the view “Board”". */
  text: string;
  /** Shows it with its Undo; without this it is only remembered for Ctrl+Z. */
  notice?: boolean;
  /** Runs once it was taken back, such as showing the view again. */
  back?(): void;
}

/** What changed from one view to the next, in a notice's words; null when it is only how wide the columns are. */
export function changeWords(was: TagView, now: TagView): string | null {
  if (was.name !== now.name) return `Renamed the view “${was.name}” to “${now.name}”`;
  const keys = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter((k) => JSON.stringify(was[k]) !== JSON.stringify(now[k]));
  if (keys.every((k) => k === "widths")) return null;
  const said: Record<string, string> = { filter: "filters", filter_mode: "filters", sort: "sort", columns: "columns", group_by: "grouping", calcs: "calculations", limit: "number of entries", page_limit: "number of entries" };
  const parts = [...new Set(keys.map((k) => said[k]).filter(Boolean))];
  return `Changed the ${parts.length === 1 ? `${parts[0]} of the view` : "view"} “${now.name}”`;
}

/** Saves the views; `told` is how it can be taken back, none for a change that is no step. */
export async function saveViews(tag: string, next: readonly TagView[], told: Told | null): Promise<boolean> {
  const before = viewsNow(tag);
  const { saveViews: save } = useTags.getState();
  if (!(await save(tag, next))) return false;
  if (!told) return true;
  const after = viewsNow(tag);
  const undo: UndoNotice = {
    label: "Undo",
    run: async () => {
      if (!(await save(tag, before as unknown as TagView[]))) return false;
      told.back?.();
      return true;
    },
    // Another window, an agent or a file on disk may have changed them since.
    fits: () => same(viewsNow(tag), after),
    again: () => save(tag, after as unknown as TagView[]),
    fitsAgain: () => same(viewsNow(tag), before),
  };
  if (told.notice) useWorkspace.getState().toast(told.text, undo);
  else remember(told.text, undo);
  return true;
}
