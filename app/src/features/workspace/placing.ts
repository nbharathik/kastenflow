// Where a note sits (its project and the page it is in), putting a page
// inside another as in Notion, and putting a note back where it sat, so a
// move or a nest can be undone from its notice.

import type { NoteMeta, Placed } from "../../lib/vault/types";
import { titleOf } from "./names";
import { followMoved } from "../pick/follow-moved";
import { flushOpenPage } from "./page/open-page";
import { useWorkspace } from "./store";
import { NoLongerFits, takeBack } from "./take-back";
import { isWithin, noteAt, treeOf } from "./tree";
import { still, type Say } from "./undo";

export interface Spot {
  project: string | null;
  /** The path of the page it is in, if any. */
  parent: string | null;
  /** It was waiting in the inbox. */
  inbox?: boolean;
  /** The folder it lay in: a move only leads to KastenFlow's own ones. */
  folder: string;
}

const folderOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf("/")));

/** Where the note at `path` sits now. */
export function spotOf(notes: readonly NoteMeta[], path: string): Spot | null {
  const note = noteAt(notes, path);
  if (!note) return null;
  const parent = note.parent ? treeOf(notes).byId.get(note.parent) : undefined;
  return { project: note.project ?? null, parent: parent && parent.path !== note.path ? parent.path : null, inbox: note.path.startsWith("inbox/"), folder: folderOf(note.path) };
}

/** The notes among `paths` that can go inside the page `into`: pages and
 * cards, not it, not in it already, and not a page it is inside. */
export function nestable(notes: readonly NoteMeta[], paths: readonly string[], into: NoteMeta): NoteMeta[] {
  return paths
    .map((path) => noteAt(notes, path))
    .filter((n): n is NoteMeta => n !== undefined && (n.kind === "page" || n.kind === "card") && n.path !== into.path)
    .filter((n) => !(into.id && n.parent === into.id) && !isWithin(notes, into.path, n));
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Puts the page at `path` inside the page at `parent`, or with null makes
 * it a page of its own; the notice offers Undo unless `undo` is false. */
export async function nestNote(path: string, parent: string | null, undo = true, say: Say = useWorkspace.getState().toast): Promise<Placed | null> {
  const ws = useWorkspace.getState();
  if (!ws.client) return null;
  const spot = spotOf(ws.notes, path);
  await flushOpenPage();
  let note: Placed;
  try {
    note = await ws.client.nest(path, parent);
  } catch (err) {
    say(message(err), { failed: true, again: () => nestNote(path, parent, undo) });
    return null;
  }
  await useWorkspace.getState().renamed(path, { note, relinked: note.relinked }, note.moves);
  if (undo) {
    const into = parent ? noteAt(useWorkspace.getState().notes, parent) : undefined;
    const text = into ? `Put “${titleOf(note.meta)}” in “${titleOf(into)}”` : `“${titleOf(note.meta)}” is a page of its own`;
    say(text, spot ? {
      label: "Undo",
      run: (say) => takeBackPlaced(note, spot, say),
      fits: () => still(note.meta, (n) => [n.project, n.parent]),
      again: (say) => nestNote(path, parent, true, say),
      fitsAgain: () => JSON.stringify(spotOf(useWorkspace.getState().notes, path)) === JSON.stringify(spot),
    } : undefined);
  }
  return note;
}

/** Takes a move or a nesting back. Its commit gives back every byte and the folder it came from; without one, or when
 * the page was changed since in the same lines, it is placed where it sat once more. */
export async function takeBackPlaced(placed: Placed, spot: Spot, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const { client } = useWorkspace.getState();
  if (client && placed.commit) {
    // Typing waiting to be written is a change like any other, so it is seen as one.
    await flushOpenPage();
    try {
      await takeBack(client, placed.commit);
      await followMoved(new Map(placed.moves.map(([from, to]) => [to, from]))).catch(() => {}); // It is back; what shows it is read again at the next change on disk.
      return true;
    } catch (err) {
      if (!(err instanceof NoLongerFits)) throw err;
    }
  }
  return putBack(placed.meta.path, spot, say);
}

/** Puts the note now at `path` back at `spot`, without a notice of its own but for what went wrong, and for a folder it
 * could not go back to. False when it is not there after. */
export async function putBack(path: string, spot: Spot, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const at = await placeAt(path, spot, say);
  const now = at === null ? undefined : noteAt(useWorkspace.getState().notes, at);
  if (now && !spot.inbox && folderOf(now.path) !== spot.folder) say(`“${titleOf(now)}” is back, but in ${folderOf(now.path)}, not in ${spot.folder || "the vault’s own folder"}`);
  return at !== null;
}

/** Where the note at `path` is once it was moved and nested as `spot` says; null when that did not work. */
async function placeAt(path: string, spot: Spot, say: Say): Promise<string | null> {
  const ws = useWorkspace.getState();
  if (spot.inbox) {
    if (path.startsWith("inbox/")) return path;
    if (!ws.client) return null;
    try {
      const note = await ws.client.moveToInbox(path);
      await useWorkspace.getState().renamed(path, { note, relinked: note.relinked }, note.moves);
      return note.meta.path;
    } catch (err) {
      say(message(err), "failed");
      return null;
    }
  }
  const here = spotOf(ws.notes, path);
  if (spot.parent) return here?.parent === spot.parent ? path : ((await nestNote(path, spot.parent, false, say))?.meta.path ?? null);
  let at: string | null = path;
  if (here && here.project !== spot.project) at = await ws.move(path, spot.project, true, say);
  if (at === null || !noteAt(useWorkspace.getState().notes, at)?.parent) return at;
  return (await nestNote(at, null, false, say))?.meta.path ?? null;
}
