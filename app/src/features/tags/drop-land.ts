// Pages dropped at a place in a tag's view: they gain the tag, the value of the
// group or column they were dropped in, and their place in the view's order by
// hand. All of it is one change with one Undo. A vault that makes no commits
// adds the tag and the value, and leaves the order.

import { BATCH_LIMITS, type BatchChange } from "../../lib/vault/batch-types";
import { viewOrder } from "../../lib/vault/batch-changes";
import { isPagePath } from "../../lib/vault/note-name";
import type { NoteMeta } from "../../lib/vault/types";
import { runAll, tellAll } from "../pick/run-all";
import { titleOf } from "../workspace/names";
import { flushPath, reloadOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { valuesFor, type DropSpot } from "./drop-place";
import { addPagesToTag, hiddenBy, type Destination } from "./membership";
import { applyView, notesWith } from "./model";
import { useTags } from "./store";
import { placed } from "./views/kanban/place";
import { tagChanges } from "./views/table/bulk-changes";
import { plainRefusal, undoOf } from "./views/table/bulk-run";
import { MAX_ORDER } from "./views/table/manual-order";

/** The ids of the tag's pages once `moving` stand at the spot; null when no order is kept, or none can be. */
function orderAt(moving: readonly NoteMeta[], spot: DropSpot, { tag, view, schema }: Destination): string[] | null {
  if (spot.over === null) return null;
  // Every page in its order now, filters aside, so that a hidden one keeps its place.
  const pool = applyView(notesWith(useWorkspace.getState().notes, tag), { ...view, filter: [] }, schema);
  const had = new Set(pool.map((n) => n.path));
  const all = [...pool, ...moving.filter((n) => !had.has(n.path))];
  if (all.length > MAX_ORDER || all.some((n) => !n.id)) return null;
  const next = placed(all.map((n) => n.path), moving.map((n) => n.path), spot.after ? { before: null, after: spot.over } : { before: spot.over, after: null });
  const ids = new Map(all.map((n) => [n.path, n.id!]));
  return next && next.map((path) => ids.get(path)!);
}

export async function landInTag(paths: readonly string[], spot: DropSpot, destination: Destination): Promise<void> {
  const { client, notes, toast } = useWorkspace.getState();
  const { tag, view, schema } = destination;
  const pages = [...new Set(paths)].filter(isPagePath).flatMap((path) => noteAt(notes, path) ?? []);
  const values = valuesFor(pages, spot.group, schema).map(({ note, props }): BatchChange => ({ kind: "update_props", path: note.path, props }));
  const order = orderAt(pages, spot, destination);
  const changes = [...tagChanges(pages, tag).changes, ...values, ...(order ? [viewOrder(tag, view.name, order)] : [])];
  if (!client || (values.length === 0 && !order) || changes.length > BATCH_LIMITS.changes) return void (await addPagesToTag(paths, destination));
  const touched = pages.map((n) => n.path);
  const what = pages.length === 1 ? `“${titleOf(pages[0]!)}”` : `${pages.length} pages`;
  const said = `Put ${what} in ${spot.group ? spot.group.label : `#${tag}`}`;
  try {
    // Typing waiting in an open page is written first, so that the change builds on it.
    await flushPath(...touched);
    const run = await client.runBatch(changes, said);
    await useWorkspace.getState().refresh();
    await useTags.getState().load();
    for (const path of touched) reloadOpenPage(path);
    toast(said, undoOf(run, touched, pages.length === 1 ? "Put the page back" : "Put the pages back"));
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    if (!/needs the vault's history|needs the desktop app/.test(why)) return toast(plainRefusal(why), "failed");
    if (tagChanges(pages, tag).changes.length > 0 && !(await addPagesToTag(touched, destination))) return;
    if (values.length > 0) tellAll(await runAll(values, { reason: said }), { noun: "page", did: (some) => `Put ${some} in ${spot.group!.label}`, undone: "Put the value back" });
  }
  // Pages put here by hand stay in sight, whatever the filters say.
  const now = useWorkspace.getState().notes;
  const hidden = hiddenBy(touched.flatMap((path) => noteAt(now, path) ?? []), destination, now);
  if (hidden.length > 0) destination.reveal?.(hidden);
}
