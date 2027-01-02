// Pages dropped in a tree at a place that takes more than one change: between
// the sub-pages of another page, or several at once. Each is one thing for the
// person, with one notice and one Undo.

import type { BatchChange } from "../../lib/vault/batch-types";
import { titleOf } from "./names";
import { placeInside, spotOf } from "./placing";
import { moveBeside, storeOrder } from "./reorder";
import { useWorkspace } from "./store";
import { noteAt, treeOf } from "./tree";
import { still, type Say } from "./undo";

/** Puts the page at `path` into the page at `holder`, before (or with `after`, behind) the sub-page at `target`. */
export async function putBeside(path: string, target: string, after: boolean, holder: string, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const { notes } = useWorkspace.getState();
  const spot = JSON.stringify(spotOf(notes, path));
  const before = noteAt(notes, holder)?.childrenOrder ?? [];
  const put = await placeInside(path, holder, say);
  if (!put) return false;
  const { meta } = put.note;
  await moveBeside(meta.path, put.at(target), after, true);
  // Told by its id, as it may be renamed until this is undone.
  const into = () => treeOf(useWorkspace.getState().notes).byId.get(meta.parent ?? "");
  const order = JSON.stringify(into()?.childrenOrder);
  const page = into();
  say(`Put “${titleOf(meta)}” in “${page ? titleOf(page) : holder}”`, {
    label: "Undo",
    run: async (say) => {
      const page = into();
      // An order the person changed since is theirs, and stays.
      if (page && JSON.stringify(page.childrenOrder) === order && !(await storeOrder(page.path, before, say))) return false;
      return put.back(say);
    },
    fits: () => still(meta, (n) => [n.project, n.parent]),
    again: (say) => putBeside(path, target, after, holder, say),
    fitsAgain: () => JSON.stringify(spotOf(useWorkspace.getState().notes, path)) === spot,
  });
  return true;
}

/** Makes changes to where several pages sit as one, with one notice; `where` follows "Moved 3 pages", and `also` is taken back with them. */
export async function placeMany(changes: BatchChange[], where: string, also?: () => Promise<void>): Promise<void> {
  const { runAll, tellAll } = await import("../pick/run-all");
  tellAll(await runAll(changes, { reason: `Move ${changes.length} pages ${where}` }), { noun: "page", did: (these) => `Moved ${these} ${where}`, undone: "Moved back", also });
}
