// Putting a page's sub-pages in an order: one commit per move, with Undo in
// the notice. The order lives in the parent page (kasten-core's
// reorder_children); the sidebar and the page's own list both read it.

import type { NoteMeta } from "../../lib/vault/types";
import { titleOf } from "./names";
import { flushOpenPage, reloadOpenPage } from "./page/open-page";
import { useWorkspace } from "./store";
import { holderOf, noteAt, rowsUnder } from "./tree";
import { movedIds, steppedIds } from "./tree-order";
import { still, type Say } from "./undo";

/** The page `note` is in and the pages beside it in the order shown (itself
 * included), or null when it is not inside a page. */
export function siblingsOf(notes: readonly NoteMeta[], note: NoteMeta): { holder: NoteMeta; list: NoteMeta[] } | null {
  const holder = holderOf(notes, note);
  if (!holder) return null;
  const inside = rowsUnder(notes, holder);
  // A project's cards stand after its pages, so each is put in order among its like.
  const list = holder.kind === "project" ? inside.filter((n) => (n.kind === "card") === (note.kind === "card")) : inside;
  return list.some((n) => n.path === note.path) ? { holder, list } : null;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Puts the ids in `ids` in order under the page at `holder`; the page as it is then, or null when it was refused, which is said. */
export async function storeOrder(holder: string, ids: string[], say: Say = useWorkspace.getState().toast): Promise<NoteMeta | null> {
  const ws = useWorkspace.getState();
  if (!ws.client) return null;
  await flushOpenPage();
  try {
    const file = await ws.client.reorderChildren(holder, ids);
    useWorkspace.getState().noteChanged(file.meta);
    reloadOpenPage(holder);
    return file.meta;
  } catch (err) {
    say(message(err), "failed");
    return null;
  }
}

/** Stores `ids` as the order under `holder` and says so, with Undo back to the
 * order it had. */
async function reorder(holder: NoteMeta, ids: string[], text: string, quiet = false, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const before = holder.childrenOrder ?? [];
  const saved = await storeOrder(holder.path, ids, say);
  if (!saved || quiet) return saved !== null;
  const order = (n: NoteMeta) => n.childrenOrder ?? [];
  say(text, {
    label: "Undo",
    run: async (say) => (await storeOrder(holder.path, before, say)) !== null,
    fits: () => still(saved, order),
    again: (say) => reorder({ ...holder, childrenOrder: before }, ids, text, false, say),
    fitsAgain: () => still({ ...saved, childrenOrder: before }, order),
  });
  return true;
}

/** Moves the sub-page at `path` one place up (-1) or down (1) among its
 * siblings. Always says what happened, so there is no silent key press. */
export async function moveStep(path: string, step: -1 | 1): Promise<boolean> {
  const { notes, toast } = useWorkspace.getState();
  const note = noteAt(notes, path);
  const found = note ? siblingsOf(notes, note) : null;
  if (!note || !found) {
    toast(note ? `“${titleOf(note)}” is in no page, so it has no order to change.` : "Open a page first");
    return false;
  }
  const ids = note.id ? steppedIds(found.list, note.id, step) : null;
  if (!ids) {
    toast(found.list.length < 2 ? `It is the only page inside “${titleOf(found.holder)}”.` : `“${titleOf(note)}” is already ${step < 0 ? "first" : "last"}.`);
    return false;
  }
  return reorder(found.holder, ids, `Moved “${titleOf(note)}” ${step < 0 ? "up" : "down"}`);
}

/** Moves the sub-page at `path` before (or with `after`, behind) the sibling
 * at `target`. `quiet` leaves the notice to what this is a part of. */
export async function moveBeside(path: string, target: string, after: boolean, quiet = false): Promise<boolean> {
  const { notes } = useWorkspace.getState();
  const note = noteAt(notes, path);
  const beside = noteAt(notes, target);
  const found = note ? siblingsOf(notes, note) : null;
  if (!note?.id || !beside?.id || !found) return false;
  const ids = movedIds(found.list, note.id, beside.id, after);
  if (!ids) return false;
  return reorder(found.holder, ids, `Moved “${titleOf(note)}” ${after ? "after" : "before"} “${titleOf(beside)}”`, quiet);
}
