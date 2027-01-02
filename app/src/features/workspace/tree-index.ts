// The sidebar's index: one per notes array, built once and cached. Lists
// that did not change keep their identity from the previous index, so rows
// can skip re-rendering when one note is saved.

import type { NoteMeta } from "../../lib/vault/types";
import { homePage } from "./home-page";
import { HOLDS_PAGES } from "./page/new-page-home";
import { byTitle, folderTree, share, shareMap } from "./tree-parts";
import { arranged } from "./tree-order";
import { patch } from "./tree-patch";
import { inOtherFolder, type TreeIndex } from "./tree-types";

const cache = new WeakMap<readonly NoteMeta[], TreeIndex>();
let last: TreeIndex | null = null;
let lastNotes: readonly NoteMeta[] | null = null;

type Holders = Pick<TreeIndex, "byId" | "projectNote" | "cut">;

/** The page or project that `note` names as the one it is in. Anything else (a
 * journal day, a card) holds none (page/new-page-home.ts). */
function parentIn({ byId, cut }: Holders, note: NoteMeta): NoteMeta | undefined {
  const parent = note.parent && !cut.has(note.path) ? byId.get(note.parent) : undefined;
  return parent && parent.path !== note.path && HOLDS_PAGES.has(parent.kind) ? parent : undefined;
}

/** The page of the project whose folder `note` lies in, if that is another. */
function projectIn({ projectNote }: Holders, note: NoteMeta): NoteMeta | undefined {
  const project = note.project ? projectNote.get(note.project) : undefined;
  return project?.path === note.path ? undefined : project;
}

/** What `note` is directly inside: the page it names, else the page of the project it lies in. Undefined at the top. */
export const holderIn = (index: Holders, note: NoteMeta): NoteMeta | undefined => parentIn(index, note) ?? projectIn(index, note);

/** Where to cut the rings of parents that files changed by hand, or on two
 * computers at once, can have: at the first of those in it that name one, so
 * that all of them have a row. */
function ringCuts(notes: readonly NoteMeta[], index: Holders): Set<string> {
  const cut = new Set<string>();
  /** In which walk up each note was passed. */
  const passed = new Map<string, number>();
  notes.forEach((note, walk) => {
    let at: NoteMeta | undefined = note;
    for (; at && !passed.has(at.path); at = holderIn(index, at)) passed.set(at.path, walk);
    if (!at || passed.get(at.path) !== walk) return;
    const ring = [at];
    for (let next = holderIn(index, at); next && next.path !== at.path; next = holderIn(index, next)) ring.push(next);
    cut.add(ring.filter((n) => parentIn(index, n)).reduce((a, b) => (a.path < b.path ? a : b)).path);
  });
  return cut;
}

const into = (map: Map<string, NoteMeta[]>, key: string, note: NoteMeta): void => {
  const list = map.get(key);
  if (list) list.push(note);
  else map.set(key, [note]);
};

/** A fresh index (exported for tests; callers use `treeOf`). */
export function build(notes: readonly NoteMeta[]): TreeIndex {
  const byPath = new Map<string, NoteMeta>();
  const byId = new Map<string, NoteMeta>();
  const titles = new Map<string, NoteMeta>();
  const children = new Map<string, NoteMeta[]>();
  const grouped = new Map<string, NoteMeta[]>();
  const projectNote = new Map<string, NoteMeta>();
  const projectList: NoteMeta[] = [];
  const topList: NoteMeta[] = [];
  const looseAll: NoteMeta[] = [];
  const elsewhere: NoteMeta[] = [];
  const inbox: NoteMeta[] = [];
  const journal: NoteMeta[] = [];
  const templateList: NoteMeta[] = [];
  const openableList: NoteMeta[] = [];

  for (const n of notes) {
    byPath.set(n.path, n);
    if (n.id && !byId.has(n.id)) byId.set(n.id, n);
    if (n.kind === "project" && n.project && !projectNote.has(n.project)) projectNote.set(n.project, n);
  }
  const rings = { byId, projectNote, cut: new Set<string>() };
  const index = { ...rings, cut: ringCuts(notes, rings) };
  const loose = (n: NoteMeta) => n.kind === "page" && !n.path.startsWith("inbox/") && !inOtherFolder(n.path);
  // The person's own Home stands at the head of the sidebar already: the list
  // of loose pages has its sub-pages in the place of it.
  const own = homePage(notes);
  const front = own && loose(own) && !holderIn(index, own) ? own : undefined;
  for (const n of notes) {
    if (n.kind === "template") {
      // The pages inside a saved project setup (templates/setups/) are parts of it, not templates to start a page from.
      if (n.path.startsWith("templates/") && !n.path.startsWith("templates/setups/")) templateList.push(n);
      continue;
    }
    openableList.push(n);
    const lower = n.title.toLowerCase();
    if (!titles.has(lower)) titles.set(lower, n);
    const parent = parentIn(index, n);
    if (parent) into(children, n.parent!, n);
    // What its row stands under: nothing where no page holds it, or one without a row of its own.
    const holder = parent && parent !== front ? parent : projectIn(index, n);
    if (holder?.kind === "project" && holder.project && projectNote.get(holder.project) === holder && (parent || n.kind === "page" || n.kind === "card")) into(grouped, holder.project, n);
    if (n.kind === "project") {
      projectList.push(n);
      if (!holder) topList.push(n);
    }
    // A project keeps a journal of its own: its days are not the days of the vault's.
    if (n.kind === "journal" && !n.path.startsWith("projects/")) journal.push(n);
    if (n.path.startsWith("inbox/")) inbox.push(n);
    if (holder) continue;
    if (inOtherFolder(n.path)) elsewhere.push(n);
    else if (n !== front && loose(n)) looseAll.push(n);
  }
  for (const [id, list] of children) children.set(id, arranged(byId.get(id)?.childrenOrder, list.sort(byTitle)));
  const projectPages = new Map<string, NoteMeta[]>();
  for (const [project, list] of grouped) {
    const order = projectNote.get(project)?.childrenOrder;
    list.sort(byTitle);
    projectPages.set(project, [...arranged(order, list.filter((n) => n.kind !== "card")), ...arranged(order, list.filter((n) => n.kind === "card"))]);
  }

  const prev = last;
  return {
    byPath,
    byId,
    titles,
    children: shareMap(prev?.children, children),
    projectPages: shareMap(prev?.projectPages, projectPages),
    projectNote,
    projects: share(prev?.projects, projectList.sort(byTitle)),
    topProjects: share(prev?.topProjects, topList.sort(byTitle)),
    cut: index.cut,
    loose: share(prev?.loose, looseAll.sort(byTitle)),
    folders: elsewhere.length === 0 && prev?.folders.count === 0 ? prev.folders : folderTree(elsewhere),
    inbox: share(prev?.inbox, inbox.sort((a, b) => b.modified - a.modified)),
    journal: share(prev?.journal, journal.sort((a, b) => (a.path < b.path ? 1 : a.path > b.path ? -1 : 0))),
    templates: share(prev?.templates, templateList),
    openable: share(prev?.openable, openableList),
  };
}

/** The index for this notes array, built on first use. */
export function treeOf(notes: readonly NoteMeta[]): TreeIndex {
  let index = cache.get(notes);
  if (!index) {
    index = (last && lastNotes && patch(last, lastNotes, notes)) || build(notes);
    cache.set(notes, index);
    last = index;
    lastNotes = notes;
  }
  return index;
}
