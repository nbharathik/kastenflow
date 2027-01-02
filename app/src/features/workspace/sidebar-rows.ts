// What the sidebar lists under a row, and how a typed filter narrows the
// tree. Built on tree.ts's index: quick notes and captures stay out of the
// rows unless asked for, pinned pages come first, and the filter finds
// titles with their parents so the tree can open out around them.

import type { NoteMeta } from "../../lib/vault/types";
import { arrangeProjects, arrangeTop, isArchived, partitionArchived, type Arrangement } from "./project-order";
import { ancestors, loosePages, projects, rowsUnder, topProjects, treeOf } from "./tree";

/** Rows a list shows before "Show more": a project's sidebar stays short. */
export const FIRST_ROWS = 15;
/** Rows "Show more" adds. */
export const MORE_ROWS = 100;

interface Made {
  cards: boolean;
  pinned: readonly string[];
  rows: NoteMeta[];
}

const made = new WeakMap<NoteMeta[], Made>();

/** An archived project stands apart at the end of its section, not in the page it is in. */
const isApart = (note: NoteMeta) => note.kind === "project" && isArchived(note);

/** `rows` as the sidebar lists them: without cards (quick notes and
 * captures) unless `cards` and without archived projects, pinned ones first,
 * each group in the order it came. The same array while the rows, the
 * setting and the pins hold, so rows can skip redrawing. */
export function shownRows(rows: NoteMeta[], cards: boolean, pinned: readonly string[]): NoteMeta[] {
  if (rows.length === 0) return rows;
  const known = made.get(rows);
  if (known && known.cards === cards && known.pinned === pinned) return known.rows;
  let out = rows.filter((n) => (cards || n.kind !== "card") && !isApart(n));
  if (pinned.length > 0 && out.length > 1) {
    const pins = new Set(pinned);
    const first = out.filter((n) => pins.has(n.path));
    if (first.length > 0 && first.length < out.length) out = [...first, ...out.filter((n) => !pins.has(n.path))];
  }
  if (out.length === rows.length && out.every((n, i) => n === rows[i])) out = rows;
  made.set(rows, { cards, pinned, rows: out });
  return out;
}

/** What nests under `note` in the sidebar: what is directly inside it (of a
 * project its cards too when `cards`). */
export function sidebarRows(notes: readonly NoteMeta[], note: NoteMeta, cards: boolean, pinned: readonly string[]): NoteMeta[] {
  return shownRows(rowsUnder(notes, note), cards, pinned);
}

/** What a section of the sidebar lists at its top, and at its end the archived projects, by title. `rest`: pages nobody put in
 * a place, of which a long list shows the first. */
export interface TopRows {
  kept: readonly NoteMeta[];
  rest: readonly NoteMeta[];
  archived: readonly NoteMeta[];
}

/** The pages and projects that are in no other page. Studios, by their folders, are listed apart. */
export function pagesAtTop(notes: readonly NoteMeta[], studios: ReadonlySet<string>, prefs: Arrangement): TopRows {
  const ordinary = (list: readonly NoteMeta[]) => partitionArchived(list.filter((n) => !studios.has(n.project ?? "")));
  return { ...arrangeTop(ordinary(topProjects(notes)).active, loosePages(notes), prefs), archived: ordinary(projects(notes)).archived };
}

/** The Studios, in the same way. */
export function studiosAtTop(notes: readonly NoteMeta[], studios: ReadonlySet<string>, prefs: Arrangement): TopRows {
  const mine = (list: readonly NoteMeta[]) => partitionArchived(list.filter((n) => studios.has(n.project ?? "")));
  return { kept: arrangeProjects(mine(topProjects(notes)).active, prefs), rest: [], archived: mine(projects(notes)).archived };
}

/** What holds the row of `note`, innermost first: nothing that an archived project is in. */
export function rowsOver(notes: readonly NoteMeta[], note: NoteMeta): NoteMeta[] {
  const way = [note, ...ancestors(notes, note).reverse()];
  const apart = way.findIndex(isApart);
  return way.slice(1, apart < 0 ? undefined : apart + 1);
}

/** A whiteboard or deck the filter can match as well. */
export interface Named {
  path: string;
  title: string;
  project: string | null;
}

/** What a typed filter leaves of the tree. */
export interface TreeMatch {
  /** The lower-case text asked for. */
  query: string;
  /** Paths of rows to show: matches and what holds them. */
  show: ReadonlySet<string>;
  /** Paths of rows to open out: what holds a match. */
  open: ReadonlySet<string>;
}

const lowered = new WeakMap<readonly NoteMeta[], string[]>();

/** The rows whose title contains `query` (any case), with the rows that
 * hold them: parent pages and the project. Null for an empty filter. One
 * lower-casing of every title is kept per notes list, so each key pressed
 * is a plain scan of strings. */
export function matchTree(notes: readonly NoteMeta[], query: string, named: readonly Named[] = []): TreeMatch | null {
  const text = query.trim().toLowerCase();
  if (!text) return null;
  let titles = lowered.get(notes);
  if (!titles) {
    titles = notes.map((n) => n.title.toLowerCase());
    lowered.set(notes, titles);
  }
  const index = treeOf(notes);
  const show = new Set<string>();
  const open = new Set<string>();
  const holder = (path: string) => {
    show.add(path);
    open.add(path);
  };
  for (let i = 0; i < notes.length; i++) {
    if (!titles[i]!.includes(text)) continue;
    const note = notes[i]!;
    if (note.kind === "template") continue;
    show.add(note.path);
    for (const parent of rowsOver(notes, note)) holder(parent.path);
  }
  for (const item of named) {
    if (!item.title.toLowerCase().includes(text)) continue;
    show.add(item.path);
    const project = item.project ? index.projectNote.get(item.project) : undefined;
    if (project) for (const parent of [project, ...rowsOver(notes, project)]) holder(parent.path);
  }
  return { query: text, show, open };
}
