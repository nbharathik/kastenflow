// Pages and projects are one thing: a page with pages inside it is a project.
// A page of the library becomes one the first time the person puts a page
// inside it, and keeps its text, its place and its links (kasten-core's
// engine/into_project.rs). What stays a page, as Home does, holds its pages as
// pages always did.

import type { NoteMeta, Placed } from "../../lib/vault/types";
import { saysHome } from "./home-page";
import { titleOf } from "./names";
import { newPageHome } from "./page/new-page-home";
import { isArchived } from "./project-order";
import { useWorkspace } from "./store";
import { ancestors, childrenOf, noteAt } from "./tree";

/** Whether the page can become a project, as far as the list of notes says; the core looks at its file too. */
export const canBecomeProject = (notes: readonly NoteMeta[], note: NoteMeta): boolean =>
  note.kind === "page" && /^library\/[^/]+$/.test(note.path) && ancestors(notes, note).length === 0 && !saysHome(note) && !isArchived(note);

/** Whether the page holds pages and is no project yet, as one from before the two were one thing: it is shown as a project all the same. */
export const isLikeProject = (notes: readonly NoteMeta[], note: NoteMeta): boolean =>
  canBecomeProject(notes, note) && childrenOf(notes, note).some((n) => n.kind === "page");

/** The page that becomes a project when something goes inside the page at `path`: the one all of them are in. Null when it is in a project already, or stays a page. */
export function toBeProject(notes: readonly NoteMeta[], path: string): NoteMeta | null {
  const note = noteAt(notes, path);
  const way = note ? [...ancestors(notes, note), note] : [];
  const top = way[0];
  return top && way.every((n) => n.kind !== "project") && canBecomeProject(notes, top) ? top : null;
}

/** Pages on their way to being projects: two things put inside one page at once make one project. */
const underWay = new Map<string, Promise<Placed | null>>();
/** Why a page stays a page, in the words of the last answer. */
const refused = new Map<string, string>();

/** Makes the page at `path` the project it is the page of from now on; null when it stays a page. */
async function become(path: string): Promise<Placed | null> {
  const { client, renamed } = useWorkspace.getState();
  if (!client) return null;
  try {
    const placed = await client.pageToProject(path);
    await renamed(path, { note: placed, relinked: placed.relinked }, placed.moves);
    return placed;
  } catch (err) {
    // Nothing was written, and the page holds pages as it is.
    refused.set(path, err instanceof Error ? err.message : String(err));
    return null;
  }
}

/** Makes room for a page inside the page at `path`: what that changed, with where each file went, or null when it has room as it is. */
export async function makeRoom(path: string): Promise<Placed | null> {
  const top = toBeProject(useWorkspace.getState().notes, path)?.path;
  if (!top) return null;
  let made = underWay.get(top);
  if (!made) {
    made = become(top).finally(() => underWay.delete(top));
    underWay.set(top, made);
  }
  return made;
}

/** Makes room for a page inside the page at `path`, and says where that page is then. */
export const roomInside = async (path: string): Promise<string> => new Map((await makeRoom(path))?.moves).get(path) ?? path;

/** Runs `then` with the project that `note` is the page of. A page that is no project yet is made one first; where it stays a page, that is said. */
export function asProject(note: NoteMeta, then: (project: NoteMeta) => void): void {
  if (note.project) return then(note);
  void roomInside(note.path).then((path) => {
    const made = noteAt(useWorkspace.getState().notes, path);
    if (made?.project) then(made);
    else useWorkspace.getState().toast(refused.get(note.path) ?? `“${titleOf(note)}” stays a page`, "failed");
  });
}

/** Where a page made in `note` goes (page/new-page-home.ts), once there is room for it. */
export async function homeIn(note: NoteMeta | undefined): Promise<ReturnType<typeof newPageHome>> {
  const home = newPageHome(note);
  return "parent" in home ? { parent: await roomInside(home.parent) } : home;
}

/** Whether the project `made` by making room holds no more than it did then, so that it can be a page again. */
export async function onlyRoom(made: Placed): Promise<boolean> {
  const { client, notes } = useWorkspace.getState();
  const { project } = made.meta;
  if (!client || !project) return false;
  const there = new Set(made.moves.map(([, to]) => to));
  if (notes.some((n) => n.project === project && !there.has(n.path))) return false;
  const files = (await Promise.all([client.boards(), client.decks(), client.diagrams()])).flat();
  return !files.some((file) => file.path.startsWith(`projects/${project}/`) && !there.has(file.path));
}
