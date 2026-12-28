// A project's other views (its tasks, board, pages, journal) are places of
// their own and still the one project: the tab, the window and the sidebar go
// on naming and marking the project while one of them is open.

import type { NoteMeta } from "../../lib/vault/types";
import { journalOf } from "../journal/day-path";
import type { Place } from "./tabs";
import { noteAt, treeOf } from "./tree";

/** The page of the project whose view `place` is; undefined for a page, and for a view of no project. */
export function projectOfView({ view, path }: Place, notes: readonly NoteMeta[]): NoteMeta | undefined {
  if (view === "overview") return path ? noteAt(notes, path) : undefined;
  const folder = view === "journal" ? journalOf(path) : null;
  return folder === null ? undefined : treeOf(notes).projectNote.get(folder);
}
