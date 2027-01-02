// Where a note sits (its project and the page it is in), putting a page
// inside another as in Notion, which makes that one a project, and putting a
// note back where it sat, so a move or a nest can be undone from its notice.

import type { NoteMeta, Placed, Renamed } from "../../lib/vault/types";
import { makeRoom, onlyRoom } from "./as-project";
import { titleOf } from "./names";
import { followMoved } from "../pick/follow-moved";
import { flushOpenPage, pagesMoved } from "./page/open-page";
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

/** The notes among `paths` that can go inside the page `into`: pages, cards
 * and projects, not it, not in it already, and not a page it is inside. */
export function nestable(notes: readonly NoteMeta[], paths: readonly string[], into: NoteMeta): NoteMeta[] {
  return paths
    .map((path) => noteAt(notes, path))
    .filter((n): n is NoteMeta => n !== undefined && ["page", "card", "project"].includes(n.kind) && n.path !== into.path)
    .filter((n) => !(into.id && n.parent === into.id) && !isWithin(notes, into.path, n));
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Puts the page at `path` inside the page at `parent`, or with null makes
 * it a page of its own; the notice offers Undo unless `undo` is false. The
 * page it goes into stays what it is, as a database's rows do with what is
 * inside them: where the person puts a page into another, it is `putInside`. */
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

/** A page that was put inside another. */
export interface PutIn {
  note: Placed;
  /** Where the page that was at `path` is, as the one it went into may have become a project for it, which moves what is in it. */
  at(path: string): string;
  /** Takes it out again, and makes the project it was put into the page it was. */
  back(say: Say): Promise<boolean>;
}

/** Puts the page at `path` inside the page at `parent`, which is a project from then on (as-project.ts), without a notice but for what went wrong. */
export async function placeInside(path: string, parent: string, say: Say = useWorkspace.getState().toast): Promise<PutIn | null> {
  const room = await makeRoom(parent);
  const moves = new Map(room?.moves);
  const at = (path: string) => moves.get(path) ?? path;
  const spot = spotOf(useWorkspace.getState().notes, at(path));
  const note = await nestNote(at(path), at(parent), false, say);
  if (!note || !spot) return null;
  const back = async (say: Say) => {
    if (!(await takeBackPlaced(note, spot, say))) return false;
    await backToPage(room);
    return true;
  };
  return { note, at, back };
}

/** Makes the project that `room` made for what was put inside it the page it was, once that is out again. What was put in it since keeps it a project. */
export async function backToPage(room: Placed | null): Promise<void> {
  if (room && (await onlyRoom(room))) await takeBackMoves(room.commit, room.moves).catch(() => false);
}

/** Puts the page at `path` inside the page at `parent`, which is a project from then on. One Undo takes both back. */
export async function putInside(path: string, parent: string, say: Say = useWorkspace.getState().toast): Promise<Placed | null> {
  const spot = JSON.stringify(spotOf(useWorkspace.getState().notes, path));
  const put = await placeInside(path, parent, say);
  if (!put) return null;
  const { meta } = put.note;
  const into = noteAt(useWorkspace.getState().notes, put.at(parent));
  say(`Put “${titleOf(meta)}” in “${into ? titleOf(into) : parent}”`, {
    label: "Undo",
    run: put.back,
    fits: () => still(meta, (n) => [n.project, n.parent]),
    again: (say) => putInside(path, parent, say),
    fitsAgain: () => JSON.stringify(spotOf(useWorkspace.getState().notes, path)) === spot,
  });
  return put.note;
}

/** Takes a move or a nesting back. Its commit gives back every byte and the folder it came from; without one, or when
 * the page was changed since in the same lines, it is placed where it sat once more. */
export async function takeBackPlaced(placed: Placed, spot: Spot, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  return (await takeBackMoves(placed.commit, placed.moves)) || putBack(placed.meta.path, spot, say);
}

/** Takes a rename back, of the note that was at `from` under the title `was`: by its commit, as a move, and else by the old title. */
export async function takeBackRename({ note, commit }: Renamed, from: string, was: string, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const { title } = note.meta;
  if (!(await takeBackMoves(commit, [[from, note.meta.path]]))) return useWorkspace.getState().rename(note.meta.path, was, say);
  // As a rename back says it, with the way to the new title again.
  say(`Renamed “${title}” to “${was || "Untitled"}”`, {
    label: "Undo",
    run: (say) => useWorkspace.getState().rename(from, title, say),
    fits: () => noteAt(useWorkspace.getState().notes, from)?.title === was,
  });
  return true;
}

/** Takes `commit`, which made these moves, back to the byte. False when there is none, or it no longer fits. */
async function takeBackMoves(commit: string | null | undefined, moves: readonly [string, string][]): Promise<boolean> {
  const { client } = useWorkspace.getState();
  if (!client || !commit) return false;
  // Typing waiting to be written is a change like any other, so it is seen as one.
  await flushOpenPage();
  try {
    await takeBack(client, commit);
  } catch (err) {
    if (err instanceof NoLongerFits) return false;
    throw err;
  }
  const back = new Map(moves.map(([from, to]) => [to, from]));
  // What is typed from here on goes to the files where they are now.
  pagesMoved(back);
  await followMoved(back).catch(() => {}); // It is back; what shows it is read again at the next change on disk.
  return true;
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
