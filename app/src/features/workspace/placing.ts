// Where a note sits (its project and the page it is in), putting a page
// inside another as in Notion, and putting a note back where it sat, so a
// move or a nest can be undone from its notice.

import type { NoteFile, NoteMeta, Placed } from "../../lib/vault/types";
import { titleOf } from "./names";
import { flushOpenPage } from "./page/open-page";
import { useWorkspace } from "./store";
import { isWithin, noteAt, treeOf } from "./tree";
import { still, type Say } from "./undo";

export interface Spot {
  project: string | null;
  /** The path of the page it is in, if any. */
  parent: string | null;
  /** It was waiting in the inbox. */
  inbox?: boolean;
}

/** Where the note at `path` sits now. */
export function spotOf(notes: readonly NoteMeta[], path: string): Spot | null {
  const note = noteAt(notes, path);
  if (!note) return null;
  const parent = note.parent ? treeOf(notes).byId.get(note.parent) : undefined;
  return { project: note.project ?? null, parent: parent && parent.path !== note.path ? parent.path : null, inbox: note.path.startsWith("inbox/") };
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
export async function nestNote(path: string, parent: string | null, undo = true, say: Say = useWorkspace.getState().toast): Promise<NoteFile | null> {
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
      run: (say) => putBack(note.meta.path, spot, say),
      fits: () => still(note.meta, (n) => [n.project, n.parent]),
      again: (say) => nestNote(path, parent, true, say),
      fitsAgain: () => JSON.stringify(spotOf(useWorkspace.getState().notes, path)) === JSON.stringify(spot),
    } : undefined);
  }
  return note;
}

/** Puts the note now at `path` back at `spot`, without a notice of its own but for what went wrong. False when it is not there after. */
export async function putBack(path: string, spot: Spot, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const ws = useWorkspace.getState();
  if (spot.inbox) {
    if (path.startsWith("inbox/")) return true;
    if (!ws.client) return false;
    try {
      const note = await ws.client.moveToInbox(path);
      await useWorkspace.getState().renamed(path, { note, relinked: note.relinked }, note.moves);
      return true;
    } catch (err) {
      say(message(err), "failed");
      return false;
    }
  }
  const here = spotOf(ws.notes, path);
  if (spot.parent) return here?.parent === spot.parent || (await nestNote(path, spot.parent, false, say)) !== null;
  let at: string | null = path;
  if (here && here.project !== spot.project) at = await ws.move(path, spot.project, true, say);
  if (at === null) return false;
  return !noteAt(useWorkspace.getState().notes, at)?.parent || (await nestNote(at, null, false, say)) !== null;
}
