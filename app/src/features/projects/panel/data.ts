// What the overview's own sections say of a project: how far its tasks are,
// the days that come up, its pages as a tree, and what a search in it finds.
// Pure functions over the window's lists.

import { dayOf } from "../../../lib/dates";
import { daySpan, inSpan } from "../../../lib/day-words";
import { isDoneIn } from "../../../lib/done";
import type { Hit, NoteMeta, TagSchema, TaskRow } from "../../../lib/vault/types";
import { withoutDay } from "../../../lib/repeat";
import { lineIcon } from "../../../ui/glyph";
import { dateItems, dateRanges } from "../../calendar/dates";
import { iconOf, titleOf } from "../../workspace/names";
import { childrenOf, projectNotes } from "../../workspace/tree";
import type { ProjectParts } from "../project-data";

const isTask = (note: NoteMeta) => note.kind !== "template" && note.tags.some((tag) => tag.toLowerCase() === "task");

export interface Progress {
  done: number;
  left: number;
  overdue: number;
  /** Due from today to the end of the week. */
  week: number;
}

/** How far the project's tasks are: its #task notes and the to-do lines in its pages. `rows` are the project's lines. */
export function progressOf(notes: readonly NoteMeta[], rows: readonly TaskRow[], folder: string, today: string, weekStart = 1): Progress {
  const out: Progress = { done: 0, left: 0, overdue: 0, week: 0 };
  const { to } = daySpan("this-week", today, weekStart);
  const count = (done: boolean, due: string | null) => {
    if (done) out.done++;
    else out.left++;
    if (done || due === null) return;
    if (due < today) out.overdue++;
    else if (inSpan(due, { from: today, to })) out.week++;
  };
  for (const note of notes) if (note.project === folder && isTask(note)) count(isDoneIn(note.props), dayOf(note.props.due));
  for (const row of rows) count(row.done, row.due);
  return out;
}

export interface Coming {
  /** Unique in the list. */
  id: string;
  path: string;
  title: string;
  icon: string;
  day: string;
  /** What the day is, when it is not simply when it is due: "deadline", "Ends". */
  what: string | null;
}

/** The project's days from today on, the soonest first: dates on its pages, both ends of its date ranges, and to-dos with a day. */
export function comingOf(notes: readonly NoteMeta[], rows: readonly TaskRow[], schemas: readonly TagSchema[], folder: string, today: string): Coming[] {
  const out: Coming[] = [];
  const of = (note: NoteMeta, day: string, key: string, what: string | null) => {
    if (note.project !== folder || day < today || isDoneIn(note.props)) return;
    out.push({ id: `${note.path}|${key}`, path: note.path, title: titleOf(note), icon: iconOf(note), day, what });
  };
  for (const item of dateItems(notes, schemas)) of(item.note, item.day, item.key, item.key === "due" || item.key === "date" ? null : item.key);
  for (const range of dateRanges(notes, schemas)) {
    of(range.note, range.start, "start", "starts");
    of(range.note, range.end, "end", "ends");
  }
  for (const row of rows) if (!row.done && row.due !== null && row.due >= today) out.push({ id: `${row.path}|${row.line}`, path: row.path, title: withoutDay(row.text), icon: lineIcon("todo"), day: row.due, what: null });
  return out.sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
}

export interface TreeLine {
  /** The page's path. */
  id: string;
  note: NoteMeta;
  depth: number;
  /** The path of the page it is in, null at the top. */
  parent: string | null;
  /** How many pages are in it. */
  inside: number;
  open: boolean;
}

const byTitle = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** The project's pages as the lines of a tree: by title at the top, and sub-pages in their page's own order under those that are open. */
export function linesOf(notes: readonly NoteMeta[], project: NoteMeta, isOpen: (path: string) => boolean): TreeLine[] {
  const out: TreeLine[] = [];
  const seen = new Set<string>([project.path]);
  const add = (note: NoteMeta, depth: number, parent: string | null) => {
    if (seen.has(note.path)) return;
    seen.add(note.path);
    const inside = childrenOf(notes, note);
    const open = inside.length > 0 && isOpen(note.path);
    out.push({ id: note.path, note, depth, parent, inside: inside.length, open });
    if (open) for (const child of inside) add(child, depth + 1, note.path);
  };
  const top = projectNotes(notes, project)
    .filter((n) => n.kind === "page")
    .sort((a, b) => byTitle.compare(titleOf(a), titleOf(b)));
  for (const note of top) add(note, 0, null);
  return out;
}

export interface Found {
  path: string;
  title: string;
  icon: string;
  /** What it is: "Page", "Whiteboard". */
  kind: string;
  /** The words around what was found in its text; null when its name has it. */
  around: string | null;
}

/** The most a search in a project lists. */
export const MOST_FOUND = 12;

const KINDS: Record<string, string> = { page: "Page", card: "Card", highlight: "Highlight" };

/** What `query` finds in the project: names that start with it, names with its words, then the pages whose text has them (`hits`, from the vault's search). */
export function findIn(parts: ProjectParts, hits: readonly Hit[], folder: string, query: string): Found[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const things: Found[] = [
    ...parts.recent.map((n) => ({ path: n.path, title: titleOf(n), icon: iconOf(n), kind: KINDS[n.kind] ?? "Page", around: null })),
    ...parts.boards.map((b) => ({ path: b.path, title: b.title, icon: lineIcon("board"), kind: "Whiteboard", around: null })),
    ...parts.decks.map((d) => ({ path: d.path, title: d.title, icon: lineIcon("present"), kind: "Deck", around: null })),
    ...parts.diagrams.map((d) => ({ path: d.path, title: d.title, icon: lineIcon("diagram"), kind: "Diagram", around: null })),
  ];
  const named = things.filter((t) => words.every((w) => t.title.toLowerCase().includes(w)));
  const first = named.filter((t) => t.title.toLowerCase().startsWith(words[0]!));
  const listed = [...new Set([...first, ...named])];
  const known = new Set(listed.map((t) => t.path));
  const byPath = new Map(things.map((t) => [t.path, t]));
  for (const hit of hits) {
    const thing = byPath.get(hit.path);
    if (!thing || known.has(hit.path) || !hit.path.startsWith(`projects/${folder}/`)) continue;
    known.add(hit.path);
    listed.push({ ...thing, around: hit.snippet || null });
  }
  return listed.slice(0, MOST_FOUND);
}
