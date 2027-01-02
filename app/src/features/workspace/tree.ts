// The sidebar's view of the vault: projects with their pages, loose pages,
// sub-pages under their parent, notes in other folders by folder, and
// lookups by title.
//
// Every answer comes from one index per notes array, built once and cached
// (tree-index.ts), so a sidebar of thousands of rows asks in constant time.

import { withoutPageEnding } from "../../lib/vault/note-name";
import type { NoteMeta } from "../../lib/vault/types";
import { isArchived } from "./project-order";
import { holderIn, treeOf } from "./tree-index";
import { EMPTY } from "./tree-parts";

export { build, treeOf } from "./tree-index";
export { KASTEN_FOLDERS, inOtherFolder } from "./tree-types";
export type { FolderNode, TreeIndex } from "./tree-types";

export const noteAt = (notes: readonly NoteMeta[], path: string): NoteMeta | undefined => treeOf(notes).byPath.get(path);

/** Notes a person opens: everything but templates. */
export const openable = (notes: readonly NoteMeta[]) => treeOf(notes).openable;

export const templates = (notes: readonly NoteMeta[]) => treeOf(notes).templates;

/** A template's name for the core: its file name without `.md`. */
export const templateName = (note: NoteMeta) => withoutPageEnding(note.path.slice("templates/".length));

export const projects = (notes: readonly NoteMeta[]) => treeOf(notes).projects;

/** The projects that are inside no other page. */
export const topProjects = (notes: readonly NoteMeta[]) => treeOf(notes).topProjects;

/** The page or project `note` is directly inside; undefined at the top. */
export const holderOf = (notes: readonly NoteMeta[], note: NoteMeta): NoteMeta | undefined => holderIn(treeOf(notes), note);

/** Sub-pages of `note`, by the id in their `parent` key. */
export function childrenOf(notes: readonly NoteMeta[], note: NoteMeta): NoteMeta[] {
  if (!note.id) return EMPTY;
  const index = treeOf(notes);
  // Only the note that owns the id has children (ids are unique).
  if (index.byId.get(note.id)?.path !== note.path) return EMPTY;
  return index.children.get(note.id) ?? EMPTY;
}

/** The folder of the project whose page is at `path`: `projects/<name>/`. */
export const projectFolder = (path: string): string | null => /^(projects\/[^/]+\/)_project\.md$/.exec(path)?.[1] ?? null;

/** The note at `path` and every sub-page below it, parents first: what
 * goes to the trash with it. A project's page takes every note in the
 * project's folder, and the pages below those wherever they are filed. */
export function goingWith(notes: readonly NoteMeta[], path: string): string[] {
  const root = notes.find((n) => n.path === path);
  if (!root) return [path];
  const folder = projectFolder(path);
  const out = new Set([root, ...(folder ? notes.filter((n) => n.path.startsWith(folder)) : [])]);
  // What is added while the set is walked is walked too. Another project is never taken along.
  for (const note of out) for (const child of childrenOf(notes, note)) if (!projectFolder(child.path)) out.add(child);
  return [...out].map((n) => n.path);
}

/** All that is directly inside `note`, as the sidebar lists it under its row:
 * the sub-pages of a page; of a project also what lies in its folder and is
 * in no other page, its pages first and then its cards. */
export function rowsUnder(notes: readonly NoteMeta[], note: NoteMeta): NoteMeta[] {
  const { projectNote, projectPages } = treeOf(notes);
  const isProject = note.project !== null && projectNote.get(note.project)?.path === note.path;
  return isProject ? (projectPages.get(note.project!) ?? EMPTY) : childrenOf(notes, note);
}

/** The pages directly inside `note`. What lies in a project as a card is none of them, unless it was put inside its page. */
export function pagesIn(notes: readonly NoteMeta[], note: NoteMeta): NoteMeta[] {
  const rows = rowsUnder(notes, note);
  const loose = (n: NoteMeta) => n.kind === "card" && !(n.parent && n.parent === note.id);
  return rows.some(loose) ? rows.filter((n) => !loose(n)) : rows;
}

/** Pages outside projects, the journal and the inbox. */
export const loosePages = (notes: readonly NoteMeta[]) => treeOf(notes).loose;

/** Notes in folders that are not Kasten's own, by folder. */
export const noteFolders = (notes: readonly NoteMeta[]) => treeOf(notes).folders;

export const inboxCards = (notes: readonly NoteMeta[]) => treeOf(notes).inbox;

/** The days of the vault's journal, or of that of the project in the folder `project`, newest first. */
export function journalDays(notes: readonly NoteMeta[], project: string | null = null): NoteMeta[] {
  if (project === null) return treeOf(notes).journal;
  const folder = `projects/${project}/journal/`;
  return notes.filter((n) => n.kind === "journal" && n.path.startsWith(folder)).sort((a, b) => (a.path < b.path ? 1 : -1));
}

export function findByTitle(notes: readonly NoteMeta[], title: string): NoteMeta | undefined {
  return treeOf(notes).titles.get(title.trim().toLowerCase());
}

/** What `note` is in, outermost first: the pages above it, and its project among them. */
export function ancestors(notes: readonly NoteMeta[], note: NoteMeta): NoteMeta[] {
  const index = treeOf(notes);
  const out: NoteMeta[] = [];
  const seen = new Set<string>([note.path]);
  for (let at = holderIn(index, note); at && !seen.has(at.path); at = holderIn(index, at)) {
    seen.add(at.path);
    out.unshift(at);
  }
  return out;
}

/** Those of `going` that are not inside another of them: a sub-page goes along with its page. */
export function topmost(notes: readonly NoteMeta[], going: readonly NoteMeta[]): NoteMeta[] {
  const paths = new Set(going.map((n) => n.path));
  return going.filter((n) => !ancestors(notes, n).some((a) => paths.has(a.path)));
}

/** Whether `path` is `root` or somewhere inside it. */
export function isWithin(notes: readonly NoteMeta[], path: string, root: NoteMeta): boolean {
  const note = treeOf(notes).byPath.get(path);
  if (!note) return false;
  return note.path === root.path || ancestors(notes, note).some((a) => a.path === root.path);
}

let held: { notes: readonly NoteMeta[]; current: string | undefined; paths: Set<string> } | null = null;

/** The rows that hold the open page: what it is in. Cached for the last notes
 * and page asked about. */
export function holders(notes: readonly NoteMeta[], current: string | undefined): Set<string> {
  if (held && held.notes === notes && held.current === current) return held.paths;
  const note = current ? treeOf(notes).byPath.get(current) : undefined;
  const paths = new Set(note ? ancestors(notes, note).map((a) => a.path) : []);
  held = { notes, current, paths };
  return paths;
}

const tagCache = new WeakMap<readonly NoteMeta[], { tag: string; count: number }[]>();

/** Every tag in use, most used first, with how many notes carry it. */
export function tagCounts(notes: readonly NoteMeta[]): { tag: string; count: number }[] {
  let counts = tagCache.get(notes);
  if (!counts) {
    const byTag = new Map<string, number>();
    for (const n of notes) if (n.kind !== "template") for (const t of n.tags) byTag.set(t, (byTag.get(t) ?? 0) + 1);
    counts = [...byTag].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
    tagCache.set(notes, counts);
  }
  return counts;
}

/** Journal days, projects and templates stay where they are. */
export const movable = (note: NoteMeta) => note.kind === "page" || note.kind === "card";
/** Whether a note goes inside another page, or out of it: a project does too, and stays in its folder. An archived one stands apart. */
export const goesInside = (note: NoteMeta) => movable(note) || (note.kind === "project" && !isArchived(note));
