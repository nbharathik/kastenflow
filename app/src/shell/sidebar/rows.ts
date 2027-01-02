// The sidebar's tree as one flat list: every row on show, in order, with how
// deep it lies and what holds it. Flat, because then a tree of thousands draws
// only the rows in view, and folding moves the rows below it instead of
// making a branch anew. Pure: SideTree.tsx draws it, useSideRows.ts feeds it.
//
// Opening a page never changes the list: no row opens, comes or goes because
// of it. What is open is marked where its row is on show, and else on the row
// it lies in, which is the project's while that is folded.

import { readOverview } from "../../features/projects/overview/overview";
import { statusOfProps } from "../../features/projects/state/status";
import { isHomePath } from "../../features/workspace/home-page";
import { iconOf, titleOf } from "../../features/workspace/names";
import { projectKey } from "../../features/workspace/project-order";
import { MORE_ROWS, sidebarLoose, sidebarRows, type TreeMatch } from "../../features/workspace/sidebar-rows";
import { holders, noteAt, noteFolders, treeOf, type FolderNode } from "../../features/workspace/tree";
import type { NoteMeta } from "../../lib/vault/types";
import { lineIcon } from "../../ui/glyph";
import type { IconName } from "../../ui/icons";
import type { SectionId } from "./sections";

export type RowKind = "note" | "file" | "view" | "folder" | "archived" | "more" | "none" | "naming";

export interface SideRow {
  id: string;
  section: SectionId;
  kind: RowKind;
  title: string;
  /** An emoji, or a line icon's name (ui/glyph.ts); null for a row of words only. */
  icon: string | null;
  depth: number;
  /** The row that holds it; null at the top of its section. */
  parent: string | null;
  /** Its page or file; for a project's view the project's page. */
  path: string | null;
  /** The key its fold is kept under; null when it holds nothing. */
  fold: string | null;
  open: boolean;
  /** The page or file that is open. */
  active: boolean;
  /** What is open lies in it, and has no row of its own on show. */
  holds: boolean;
  note: NoteMeta | null;
  pinned: boolean;
  /** An archived project, or what is in one. */
  quiet: boolean;
  /** Words at the end of the row, or beside the title for screen readers: a folder's count, "whiteboard", "Paused". */
  extra: string | null;
  /** The list it stands in, for "Show more". */
  list: string | null;
}

export interface SideSection {
  id: SectionId;
  /** Its header's id among the rows'. */
  head: string;
  folded: boolean;
  rows: readonly SideRow[];
}

/** Files that are no pages (whiteboards, decks, diagrams), of one kind. */
export interface FileList {
  kind: string;
  icon: IconName;
  /** What one is called, for its tooltip. */
  noun: string;
  files: readonly { path: string; title: string; project?: string | null }[];
}

export interface TreeInput {
  sections: readonly SectionId[];
  folded: readonly string[];
  notes: NoteMeta[];
  /** The page or file in the focused tab. */
  current: string | undefined;
  favourites: readonly string[];
  pinnedPages: readonly string[];
  pinnedProjects: readonly string[];
  recent: readonly string[];
  /** Quick notes and captures are listed as well. */
  showCards: boolean;
  projects: { active: readonly NoteMeta[]; archived: readonly NoteMeta[] };
  /** Null where there are no Studios (the browser preview). */
  studios: { active: readonly NoteMeta[]; archived: readonly NoteMeta[] } | null;
  files: readonly FileList[];
  match: TreeMatch | null;
  isOpen(key: string): boolean;
  limit(key: string): number;
  archivedOpen: ReadonlySet<string>;
  /** A new project's name is being typed. */
  naming: boolean;
}

/** Recent pages listed. */
export const RECENT_ROWS = 5;

export const headId = (section: SectionId): string => `head:${section}`;

const BLANK = { icon: null, path: null, fold: null, open: false, active: false, holds: false, note: null, pinned: false, quiet: false, extra: null, list: null } satisfies Partial<SideRow>;

class Builder {
  rows: SideRow[] = [];
  private used = new Set<string>();

  constructor(
    private readonly input: TreeInput,
    private readonly section: SectionId,
    private readonly holding: ReadonlySet<string>,
  ) {}

  /** A row's id: its section with its path, as one page may stand in several; a second time in the same section it is numbered. */
  private idOf(key: string): string {
    const base = `${this.section}|${key}`;
    let id = base;
    for (let n = 2; this.used.has(id); n++) id = `${base}|${n}`;
    this.used.add(id);
    return id;
  }

  add(key: string, row: Pick<SideRow, "kind" | "title"> & Partial<SideRow>, depth: number, parent: string | null): SideRow {
    const made: SideRow = { ...BLANK, ...row, id: this.idOf(key), section: this.section, depth, parent };
    this.rows.push(made);
    // The mark is on the innermost row on show.
    if (made.active || made.holds) for (let up = parent; up !== null; ) up = this.unmark(up);
    return made;
  }

  /** Takes the mark off the row `id`, and names the one that holds it. */
  private unmark(id: string): string | null {
    const row = this.rows.findLast((one) => one.id === id);
    if (row) row.holds = false;
    return row?.parent ?? null;
  }

  /** A list cut after its first rows, with a last row that shows more. */
  private cut<T extends { path: string }>(items: readonly T[], list: string, depth: number, parent: string | null, draw: (item: T) => void): void {
    const { match } = this.input;
    const shown = match ? items.filter((item) => match.show.has(item.path)) : items;
    const limit = match ? Infinity : this.input.limit(list);
    shown.slice(0, limit).forEach(draw);
    if (shown.length <= limit) return;
    const more = Math.min(MORE_ROWS, shown.length - limit);
    this.add(`more:${list}`, { kind: "more", title: `Show ${more.toLocaleString()} more of ${shown.length.toLocaleString()}`, list }, depth, parent);
  }

  notes(items: readonly NoteMeta[], list: string, depth: number, parent: string | null, quiet = false): void {
    this.cut(items, list, depth, parent, (note) => this.note(note, depth, parent, quiet));
  }

  private file(file: FileList["files"][number], of: FileList, depth: number, parent: string | null): void {
    this.add(file.path, { kind: "file", title: file.title, icon: lineIcon(of.icon), path: file.path, active: file.path === this.input.current, extra: of.noun }, depth, parent);
  }

  note(note: NoteMeta, depth: number, parent: string | null, quiet = false): void {
    const { input } = this;
    const { match } = input;
    if (match && !match.show.has(note.path)) return;
    const children = sidebarRows(input.notes, note, input.showCards || match !== null, input.pinnedPages);
    const project = note.kind === "project" ? note.project : null;
    const files = project ? input.files.map((of) => ({ of, mine: of.files.filter((f) => f.project === project) })).filter(({ mine }) => mine.length > 0) : [];
    const views = project && !match ? readOverview(note.props).tables : [];
    const holds = children.length > 0 || files.length > 0 || views.length > 0;
    const open = match?.open.has(note.path) === true || input.isOpen(note.path);
    const row = this.add(
      note.path,
      {
        kind: "note",
        title: titleOf(note),
        icon: iconOf(note),
        path: note.path,
        fold: holds || open ? note.path : null,
        open,
        active: note.path === input.current,
        holds: this.holding.has(note.path),
        note,
        pinned: project ? input.pinnedProjects.includes(projectKey(note)) && !quiet : input.pinnedPages.includes(note.path),
        quiet,
        extra: project ? statusOfProps(note.props) : null,
      },
      depth,
      parent,
    );
    if (!open) return;
    const inside = depth + 1;
    // A project's own views first, then its pages with the pinned ones on top.
    for (const view of views) this.add(`${note.path}#${view.name}`, { kind: "view", title: view.name, icon: lineIcon("table"), path: note.path, note }, inside, row.id);
    this.notes(children, note.path, inside, row.id, quiet);
    for (const { of, mine } of files) this.cut(mine, `${project}:${of.kind}`, inside, row.id, (file) => this.file(file, of, inside, row.id));
    if (!holds) this.add(`none:${note.path}`, { kind: "none", title: "No pages inside" }, inside, row.id);
  }

  folder(node: FolderNode, depth: number, parent: string | null): void {
    const { match, current } = this.input;
    const matching = match !== null && hasMatch(node, match.show);
    if (match && !matching) return;
    const key = `folder:${node.path}`;
    const open = matching || this.input.isOpen(key);
    const holds = current?.startsWith(`${node.path}/`) === true;
    const row = this.add(key, { kind: "folder", title: node.name, icon: lineIcon(open ? "folder-open" : "folder"), path: node.path, fold: key, open, holds, extra: node.count.toLocaleString() }, depth, parent);
    if (!open) return;
    for (const inner of node.folders) this.folder(inner, depth + 1, row.id);
    this.notes(node.notes, key, depth + 1, row.id);
  }

  favourites(paths: readonly string[]): void {
    const { notes, files, match } = this.input;
    for (const path of paths) {
      const note = noteAt(notes, path);
      if (note) this.note(note, 0, null);
    }
    // After the pages, kind by kind.
    for (const of of files) {
      for (const path of paths) {
        const file = of.files.find((f) => f.path === path);
        if (file && (!match || match.show.has(path))) this.file(file, of, 0, null);
      }
    }
  }

  recent(paths: readonly string[]): void {
    const { notes, match, current } = this.input;
    if (match) return;
    const pages = paths.map((path) => noteAt(notes, path)).filter((n): n is NoteMeta => n !== undefined && n.kind !== "template" && !isHomePath(notes, n.path));
    // Plain rows: a list of where you were, not another way into the tree. Home stands above them already.
    for (const note of pages.slice(0, RECENT_ROWS)) this.add(note.path, { kind: "note", title: titleOf(note), icon: iconOf(note), path: note.path, active: note.path === current, note }, 0, null);
  }

  projects({ active, archived }: { active: readonly NoteMeta[]; archived: readonly NoteMeta[] }, naming: boolean): void {
    for (const note of active) this.note(note, 0, null);
    if (naming) this.add("naming", { kind: "naming", title: "New project" }, 0, null);
    const { match } = this.input;
    const kept = match ? archived.filter((n) => match.show.has(n.path)) : archived;
    if (kept.length === 0) return;
    const key = `archived:${this.section}`;
    const open = match !== null || this.input.archivedOpen.has(this.section);
    const holds = kept.some((note) => note.path === this.input.current || this.holding.has(note.path));
    const row = this.add(key, { kind: "archived", title: `Archived (${kept.length.toLocaleString()})`, fold: key, open, holds, quiet: true }, 0, null);
    if (open) for (const note of kept) this.note(note, 1, row.id, true);
  }
}

/** Whether a note in `node`, or in a folder inside it, is left by the filter. */
function hasMatch(node: FolderNode, show: ReadonlySet<string>): boolean {
  return node.notes.some((n) => show.has(n.path)) || node.folders.some((f) => hasMatch(f, show));
}

function rowsOf(id: SectionId, input: TreeInput, holding: ReadonlySet<string>): SideRow[] | null {
  const build = new Builder(input, id, holding);
  switch (id) {
    case "Favourites":
      build.favourites(input.favourites);
      break;
    case "Recent":
      build.recent(input.recent);
      break;
    case "Projects":
      build.projects(input.projects, input.naming);
      return build.rows;
    case "Studios":
      if (!input.studios) return null;
      build.projects(input.studios, false);
      return build.rows;
    case "Pages":
      build.notes(sidebarLoose(input.notes, input.pinnedPages), "pages", 0, null);
      return build.rows;
    case "Folders":
      for (const folder of noteFolders(input.notes).folders) build.folder(folder, 0, null);
      break;
  }
  // These three show only while there is something in them.
  return build.rows.length > 0 ? build.rows : null;
}

const FIELDS = ["id", "kind", "title", "icon", "depth", "parent", "path", "fold", "open", "active", "holds", "note", "pinned", "quiet", "extra", "list"] as const;
const sameRow = (a: SideRow, b: SideRow) => FIELDS.every((key) => a[key] === b[key]);

/** What the open page lies in: the pages and the project that hold it; of a whiteboard, a deck or a diagram its project. */
function holdersOf({ notes, current, files }: TreeInput): ReadonlySet<string> {
  const holding = holders(notes, current);
  const project = holding.size > 0 || !current ? null : files.flatMap((of) => of.files).find((file) => file.path === current)?.project;
  const note = project ? treeOf(notes).projectNote.get(project) : undefined;
  return note ? new Set([note.path]) : holding;
}

/** The sections on show with their rows. What did not change since `was` is the same object, so that its row is not drawn again. */
export function sideSections(input: TreeInput, was: readonly SideSection[] = []): readonly SideSection[] {
  const holding = holdersOf(input);
  const out: SideSection[] = [];
  for (const id of input.sections) {
    const made = rowsOf(id, input, holding);
    // While a filter is typed, only the sections with something left.
    if (!made || (input.match && made.length === 0)) continue;
    const folded = input.folded.includes(id);
    const before = was.find((s) => s.id === id);
    const known = new Map(before?.rows.map((row) => [row.id, row]));
    const rows = made.map((row) => {
      const old = known.get(row.id);
      return old && sameRow(old, row) ? old : row;
    });
    const same = before !== undefined && before.rows.length === rows.length && rows.every((row, i) => row === before.rows[i]);
    out.push(same && before.folded === folded ? before : { id, head: headId(id), folded, rows: same ? before.rows : rows });
  }
  return out.length === was.length && out.every((s, i) => s === was[i]) ? was : out;
}

