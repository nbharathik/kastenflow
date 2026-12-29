// "Always open in": the way a page or a project was told to open, and everything
// inside it. The choice stands in one file, in its `opens` key, and is worked
// out from the list of notes each time something is opened: nothing is copied
// into the pages inside, so a page that moves follows its new place at once.

import type { NoteMeta } from "../../lib/vault/types";
import { isOpens, type Opens } from "./opens";
import { treeOf } from "./tree-index";

/** A choice, and the page or project it was made on. */
export interface OpensChoice {
  opens: Opens;
  from: NoteMeta;
}

/** A page's own choice. A value nobody knows stays in the file and counts as none. */
export const ownOpens = (note: Pick<NoteMeta, "opens"> | undefined): Opens | null => (isOpens(note?.opens) ? note.opens : null);

/** The project a file lies in, by its folder. */
const projectOf = (path: string): string | null => /^projects\/([^/]+)\//.exec(path)?.[1] ?? null;

/** The nearest choice for what is at `path`: its own, that of the page it is in at any depth, that of its project. `above` leaves out its own. */
export function opensChoice(notes: readonly NoteMeta[], path: string, above = false): OpensChoice | null {
  const { byPath, byId, projectNote } = treeOf(notes);
  const start = byPath.get(path);
  // A project's page opens in full: what it says is for the pages in it.
  if (start?.kind === "project") return null;
  const seen = new Set<NoteMeta>();
  // Pages that name each other as their parent are gone through once.
  for (let note = start; note && !seen.has(note); note = note.parent ? byId.get(note.parent) : undefined) {
    seen.add(note);
    const opens = above && note === start ? null : ownOpens(note);
    if (opens) return { opens, from: note };
  }
  const project = projectNote.get(start?.project ?? projectOf(path) ?? "");
  const opens = ownOpens(project);
  return project && opens ? { opens, from: project } : null;
}

/** Whether `path` is a project's own page. */
export const isProjectPage = (notes: readonly NoteMeta[], path: string): boolean => treeOf(notes).byPath.get(path)?.kind === "project";

/** The pages inside `note`, at any depth, that make a choice of their own. */
export function ownChoicesInside(notes: readonly NoteMeta[], note: NoteMeta): NoteMeta[] {
  if (note.kind === "project") return notes.filter((n) => n !== note && n.path !== note.path && n.project === note.project && ownOpens(n) !== null);
  const { children } = treeOf(notes);
  const found: NoteMeta[] = [];
  const seen = new Set<string>([note.path]);
  const walk = (id: string | null | undefined) => {
    for (const child of id ? (children.get(id) ?? []) : []) {
      if (seen.has(child.path)) continue;
      seen.add(child.path);
      if (ownOpens(child) !== null) found.push(child);
      walk(child.id);
    }
  };
  walk(note.id);
  return found;
}
