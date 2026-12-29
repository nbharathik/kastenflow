// What the Projects list does to projects. The order and the pins
// are window preferences; archiving writes `archived: true` into the
// project page with the core's `update_props` op, one commit, and moves or
// deletes nothing. Pages dropped on a project move into it with the core's
// move op.

import { useMemo } from "react";

import type { NoteMeta } from "../../lib/vault/types";
import { writeProps } from "../calendar/write";
import { useStudios } from "../studio/studios";
import { titleOf } from "./names";
import { usePrefs } from "./prefs";
import { arrangeProjects, isArchived, partitionArchived, reorder } from "./project-order";
import { useWorkspace } from "./store";
import { nestNote } from "./placing";
import { placeMany } from "./put-beside";
import { noteAt, projects, topmost, treeOf } from "./tree";
import { still, type Say } from "./undo";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Projects in use, arranged as the person set them, and archived ones by
 * title. Only a change to a project or to the arrangement redraws. */
export function useProjectLists(kind: "all" | "studio" | "ordinary" = "all"): { active: NoteMeta[]; archived: NoteMeta[] } {
  const every = useWorkspace((s) => projects(s.notes));
  const studios = useStudios((s) => s.folders);
  const projectOrder = usePrefs((s) => s.projectOrder);
  const pinnedProjects = usePrefs((s) => s.pinnedProjects);
  return useMemo(() => {
    // Studios are a kind of project of their own, listed apart from the ordinary ones.
    const all = kind === "all" ? every : every.filter((n) => studios.has(n.project ?? "") === (kind === "studio"));
    const { active, archived } = partitionArchived(all);
    return { active: arrangeProjects(active, { projectOrder, pinnedProjects }), archived };
  }, [every, studios, kind, projectOrder, pinnedProjects]);
}

/** Moves the shown project at `from` to `to` (within its group) and saves
 * the order. `shown` is every shown project's key, in order. False when
 * nothing changed. */
export function moveProject(shown: readonly string[], from: number, to: number): boolean {
  const prefs = usePrefs.getState();
  const next = reorder(prefs, shown, from, to);
  const same = next.length === prefs.projectOrder.length && next.every((key, i) => key === prefs.projectOrder[i]);
  if (!same) prefs.set({ projectOrder: next });
  return !same;
}

/** What lives in a project's pages or cards, and so moves in and out. */
const MOVES = new Set(["page", "card", "highlight"]);

/** What dropping notes on a project (with null, on Pages) does to each:
 * moves it there, or, when it is there inside a page, takes it out to the
 * top. Pages, cards and highlights go to a project; pages to Pages. */
export function droppedOn(notes: readonly NoteMeta[], paths: readonly string[], project: string | null): { note: NoteMeta; unnest: boolean }[] {
  const index = treeOf(notes);
  const out: { note: NoteMeta; unnest: boolean }[] = [];
  for (const path of paths) {
    const note = index.byPath.get(path);
    if (!note || !(project === null ? note.kind === "page" : MOVES.has(note.kind))) continue;
    const there = project === null ? note.path.startsWith("library/") : note.project === project;
    if (!there) out.push({ note, unnest: false });
    else if (note.parent && index.byId.get(note.parent)?.kind === "page") out.push({ note, unnest: true });
  }
  return out;
}

/** Moves the notes dropped on a project, or on Pages with null, there;
 * with `unnest` false, sub-pages already there stay in their page. Several
 * are one change, with one Undo. */
export async function moveInto(paths: readonly string[], project: string | null, unnest = true): Promise<void> {
  const ws = useWorkspace.getState();
  // A sub-page dragged along with its page stays in it.
  const dragged = topmost(ws.notes, paths.flatMap((path) => noteAt(ws.notes, path) ?? [])).map((n) => n.path);
  const going = droppedOn(ws.notes, dragged, project).filter((d) => unnest || !d.unnest);
  const [first] = going;
  if (!first) return;
  if (going.length === 1) return void (first.unnest ? await nestNote(first.note.path, null) : await ws.move(first.note.path, project));
  const page = project === null ? undefined : treeOf(ws.notes).projectNote.get(project);
  await placeMany(
    going.map(({ note, unnest }) => (unnest ? { kind: "set_parent", path: note.path, parent: null } : { kind: "move", path: note.path, project })),
    `to ${project === null ? "Pages" : page ? titleOf(page) : project}`,
  );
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
  say(archived ? `Archived “${title}”` : `“${title}” is back in Projects`, {
    label: "Undo",
    run: (say) => setArchived(meta, !archived, say),
    fits: () => still(meta, isArchived),
  });
  return true;
}
