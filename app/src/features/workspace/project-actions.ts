// What the lists of pages and projects do to what is in them. The order and
// the pins are window preferences; archiving writes `archived: true` into the
// project page with the core's `update_props` op, one commit, and moves or
// deletes nothing. Pages dropped on a project move into it with the core's
// move op, and a project goes inside another by its header.

import { useMemo } from "react";

import type { BatchChange } from "../../lib/vault/batch-types";
import type { NoteMeta } from "../../lib/vault/types";
import { useTreeState } from "../../shell/sidebar/tree-state";
import { writeProps } from "../calendar/write";
import { useStudios } from "../studio/studios";
import { titleOf } from "./names";
import { usePrefs } from "./prefs";
import { arrangeProjects, groupOf, isArchived, keyOfPath, partitionArchived, pinnedKeys, placeAt, reorder, type Arrangement } from "./project-order";
import { useWorkspace } from "./store";
import { nestNote, putInside } from "./placing";
import { placeMany } from "./put-beside";
import { pagesAtTop, studiosAtTop } from "./sidebar-rows";
import { holderOf, isWithin, noteAt, projects, topmost, treeOf } from "./tree";
import { still, type Say } from "./undo";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Projects in use, arranged as the person set them, and archived ones by
 * title. Only a change to a project or to the arrangement redraws. */
export function useProjectLists(): { active: NoteMeta[]; archived: NoteMeta[] } {
  const all = useWorkspace((s) => projects(s.notes));
  const projectOrder = usePrefs((s) => s.projectOrder);
  const pinnedProjects = usePrefs((s) => s.pinnedProjects);
  return useMemo(() => {
    const { active, archived } = partitionArchived(all);
    return { active: arrangeProjects(active, { projectOrder, pinnedProjects }), archived };
  }, [all, projectOrder, pinnedProjects]);
}

/** The person's order, the pins of pages and projects together, and what stays where it is. */
export const arrangement = (prefs = usePrefs.getState()): Arrangement => ({ projectOrder: prefs.projectOrder, pinnedProjects: pinnedKeys(prefs), stays: useTreeState.getState().stays });

/** Saves an order; false when it is the one there is. */
function keepOrder(next: string[]): boolean {
  const { projectOrder, set } = usePrefs.getState();
  const same = next.length === projectOrder.length && next.every((key, i) => key === projectOrder[i]);
  if (!same) set({ projectOrder: next });
  return !same;
}

/** Moves the shown one at `from` to `to` (within its group) and saves the
 * order. `shown` is every shown one's key, in order. False when nothing
 * changed. */
export const moveProject = (shown: readonly string[], from: number, to: number): boolean => keepOrder(reorder(arrangement(), shown, from, to));

/** Moves the one of `shown` with this key a place up (-1) or down (1), among the pinned ones or among the rest. */
export function stepAtTop(shown: readonly string[], key: string, step: -1 | 1): boolean {
  const at = shown.indexOf(key);
  const { start, end } = groupOf(shown, arrangement().pinnedProjects, at);
  return at >= 0 && at + step >= start && at + step <= end && moveProject(shown, at, at + step);
}

/** Pins the page or project at `path` to the top of the list it stands in, or lets it go. */
export function togglePinned(path: string): void {
  const { pinnedPages, togglePinnedPage, togglePinnedProject } = usePrefs.getState();
  const key = keyOfPath(path);
  if (key === path || pinnedPages.includes(path)) togglePinnedPage(path);
  else togglePinnedProject(key);
}

/** What lives in a project's pages or cards, and so moves in and out. */
const MOVES = new Set(["page", "card", "highlight"]);

/** A note that is dropped, and how it gets where it goes: into the project's folder or out of it, out of the page it is in there, or, a project, inside the page of the other one. */
export interface Dropped {
  note: NoteMeta;
  how: "move" | "out" | "into";
}

/** What dropping notes on a project (with null, at the top of Pages) does to
 * each. Pages, cards, highlights and other projects go to a project; pages
 * and projects to the top. What is there already is left out. */
export function droppedOn(notes: readonly NoteMeta[], paths: readonly string[], project: string | null): Dropped[] {
  const index = treeOf(notes);
  const page = project === null ? undefined : index.projectNote.get(project);
  const how = (note: NoteMeta): Dropped["how"] | null => {
    const holder = holderOf(notes, note);
    if (project === null) {
      if (note.kind === "page" && !note.path.startsWith("library/")) return "move";
      return holder && (note.kind === "page" || note.kind === "project") ? "out" : null;
    }
    // Nothing goes inside itself, also not by way of a project that is in it.
    if (page && isWithin(notes, page.path, note)) return null;
    if (note.kind === "project") return page && holder?.path !== page.path ? "into" : null;
    if (!MOVES.has(note.kind)) return null;
    if (note.project !== project) return "move";
    return holder && holder.path !== page?.path ? "out" : null;
  };
  return paths.flatMap((path) => {
    const note = index.byPath.get(path);
    const way = note && how(note);
    return way ? [{ note, how: way }] : [];
  });
}

/** The changes that put the notes at `paths` directly in a project, or with null at the top of Pages, as one batch, and what each of them
 * comes to. With `unnest` false, sub-pages already there stay in their page; one that goes along with its page always does. */
export function placeChanges(notes: readonly NoteMeta[], paths: readonly string[], project: string | null, unnest = true): { going: Dropped[]; changes: BatchChange[] } {
  const dragged = topmost(notes, paths.flatMap((path) => noteAt(notes, path) ?? [])).map((n) => n.path);
  const going = droppedOn(notes, dragged, project).filter((d) => unnest || d.how !== "out");
  const page = project === null ? undefined : treeOf(notes).projectNote.get(project);
  const changes = going.map(({ note, how }): BatchChange => (how === "move" ? { kind: "move", path: note.path, project } : { kind: "set_parent", path: note.path, parent: how === "into" ? page!.path : null }));
  return { going, changes };
}

/** Moves the notes dropped on a project, or at the top of Pages with null,
 * there; with `unnest` false, sub-pages already there stay in their page.
 * Several are one change, with one Undo. False when one that had to go
 * there did not. */
export async function moveInto(paths: readonly string[], project: string | null, unnest = true): Promise<boolean> {
  const ws = useWorkspace.getState();
  const { going, changes } = placeChanges(ws.notes, paths, project, unnest);
  const page = project === null ? undefined : treeOf(ws.notes).projectNote.get(project);
  const [first] = going;
  if (!first) return true;
  if (going.length === 1) {
    const { path } = first.note;
    if (first.how === "move") return (await ws.move(path, project)) !== null;
    return (await (first.how === "into" ? putInside(path, page!.path) : nestNote(path, null))) !== null;
  }
  await placeMany(changes, `to ${project === null ? "Pages" : page ? titleOf(page) : project}`);
  return true;
}

/** The pages and projects the sidebar lists at the top where `note` belongs, in its order: the Studios for one of them. Archived ones are not among them. */
export function besideAtTop(notes: readonly NoteMeta[], note: NoteMeta): NoteMeta[] {
  const { folders } = useStudios.getState();
  const { kept, rest } = (folders.has(note.project ?? "") ? studiosAtTop : pagesAtTop)(notes, folders, arrangement());
  return [...kept, ...rest];
}

/** Puts the page or project at `path` at place `to` of the list at the top, `others` being the keys of the rows beside it. What is inside another page comes out of it first. */
export async function putAtTop(path: string, others: readonly string[], to: number): Promise<void> {
  const before = usePrefs.getState().projectOrder;
  // Its place is given to it where it is now, and goes along as it comes out, so that its row is at once where it belongs.
  keepOrder(placeAt(arrangement(), others, keyOfPath(path), to));
  if (!(await moveInto([path], null))) usePrefs.getState().set({ projectOrder: before });
}

/**
 * Archives a project, or brings it back: `archived: true` in its page's
 * properties, or the property removed. A page open on it writes its typing
 * first and takes the change in. The toast offers Undo. False when the core refused (toasted).
 */
export async function setArchived(note: NoteMeta, archived: boolean, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const { client, noteChanged } = useWorkspace.getState();
  if (!client) return false;
  let saved;
  try {
    saved = await writeProps(client, note.path, { archived: archived ? true : null });
  } catch (err) {
    say(message(err), "failed");
    return false;
  }
  noteChanged(saved.meta);
  const title = titleOf(saved.meta);
  const meta = saved.meta;
  say(archived ? `Archived “${title}”` : `“${title}” is no longer archived`, {
    label: "Undo",
    run: (say) => setArchived(meta, !archived, say),
    fits: () => still(meta, isArchived),
  });
  return true;
}
