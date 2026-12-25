// What a project holds, for its home: its pages, cards, whiteboards, decks
// and diagrams, the newest first, and when anything in it last changed. Pure, from the
// window's lists of notes and files.

import type { BoardInfo, DeckInfo, DiagramInfo, NoteMeta, TaskRow } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";
import { childrenOf, projectNotes } from "../workspace/tree";

export interface ProjectParts {
  /** Pages and cards in the project, the project page left out, newest first. */
  recent: NoteMeta[];
  /** Every page, sub-pages too. */
  pages: NoteMeta[];
  /** The pages at the top of the project, by title, each with its number of sub-pages. */
  top: { note: NoteMeta; children: number }[];
  /** Cards and highlights, newest first. */
  cards: NoteMeta[];
  /** Whiteboards, newest first. */
  boards: BoardInfo[];
  /** Slide decks, newest first. */
  decks: DeckInfo[];
  /** draw.io diagrams, newest first. */
  diagrams: DiagramInfo[];
  /** When anything in it last changed, in milliseconds. */
  edited: number;
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });
const newest = (a: { modified: number }, b: { modified: number }) => b.modified - a.modified;

export function partsOf(notes: readonly NoteMeta[], boards: readonly BoardInfo[], project: NoteMeta, decks: readonly DeckInfo[] = [], diagrams: readonly DiagramInfo[] = []): ProjectParts {
  const folder = project.project;
  const mine = folder ? notes.filter((n) => n.project === folder && n.path !== project.path && n.kind !== "template") : [];
  const pages = mine.filter((n) => n.kind === "page");
  const cards = mine.filter((n) => n.kind === "card" || n.kind === "highlight").sort(newest);
  const top = projectNotes(notes, project)
    .filter((n) => n.kind === "page")
    .sort((a, b) => collator.compare(titleOf(a), titleOf(b)))
    .map((note) => ({ note, children: childrenOf(notes, note).length }));
  const own = folder ? boards.filter((b) => b.project === folder).sort(newest) : [];
  const ownDecks = folder ? decks.filter((d) => d.project === folder).sort(newest) : [];
  const ownDiagrams = folder ? diagrams.filter((d) => d.project === folder).sort(newest) : [];
  // A loop, not `Math.max(...list)`: a huge project would overflow the call's arguments.
  let edited = project.modified;
  for (const n of mine) if (n.modified > edited) edited = n.modified;
  for (const b of own) if (b.modified > edited) edited = b.modified;
  for (const d of ownDecks) if (d.modified > edited) edited = d.modified;
  for (const d of ownDiagrams) if (d.modified > edited) edited = d.modified;
  return { recent: [...mine].sort(newest), pages, top, cards, boards: own, decks: ownDecks, diagrams: ownDiagrams, edited };
}

/** The last answer for each project page (by the page's folder, so a few homes open at once, as in split panes, keep their own). */
const shared = new Map<string, { args: unknown[]; parts: ProjectParts }>();
const NONE: readonly DiagramInfo[] = [];
/** The most projects whose answers are kept. */
const KEPT = 8;

/** `partsOf` once per set of inputs: the cards of one home share the result. */
export function sharedParts(notes: readonly NoteMeta[], boards: readonly BoardInfo[], project: NoteMeta, decks: readonly DeckInfo[], diagrams: readonly DiagramInfo[] = NONE): ProjectParts {
  const args = [notes, boards, project, decks, diagrams];
  const key = project.path;
  const last = shared.get(key);
  if (last && last.args.every((a, i) => a === args[i])) return last.parts;
  const parts = partsOf(notes, boards, project, decks, diagrams);
  // Newest last: the oldest answer goes when more than a few are kept.
  shared.delete(key);
  shared.set(key, { args, parts });
  if (shared.size > KEPT) shared.delete(shared.keys().next().value!);
  return parts;
}

/** Whether a to-do lives in the project's folder. */
export const inFolder = (folder: string) => (row: TaskRow) => row.path.startsWith(`projects/${folder}/`);

/** Open and done to-dos among `rows`. */
export function todoCounts(rows: readonly TaskRow[]): { open: number; done: number } {
  let open = 0;
  for (const row of rows) if (!row.done) open++;
  return { open, done: rows.length - open };
}
