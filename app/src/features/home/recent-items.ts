// What Home's recent list shows and how it is picked. A vault may hold ten
// thousand notes, so one pass over every note, whiteboard, deck and diagram
// keeps only the few that are shown, and counts the rest: nothing is sorted
// whole and nothing is built for rows that are not drawn.
//
// The order is the time each row shows: when the thing was opened here or
// changed last, whichever came later (a quick note caught a moment ago, a
// deck saved by another window). While you type, the better title matches
// come before that.

import type { BoardInfo, DeckInfo, DiagramInfo, NoteMeta } from "../../lib/vault/types";
import { lineIcon } from "../../ui/glyph";
import { CAPTURES_TAG } from "../extension/captures";
import { carries } from "../tags/model";
import { homePage } from "../workspace/home-page";
import { iconOf, titleOf } from "../workspace/names";
import { openable } from "../workspace/tree";
import { NO_PROJECT, type ItemType, type RecentChoice } from "./recent-choice";

export interface HomeItem {
  path: string;
  type: ItemType;
  title: string;
  /** An icon string (a person's emoji, or `icon:name`). */
  icon: string;
  /** The project's folder name, if it is in one. */
  project: string | null;
  /** When it was opened here or changed, whichever came later; and which of the two that was. */
  at: number;
  opened: boolean;
}

export interface Sources {
  notes: readonly NoteMeta[];
  boards: readonly BoardInfo[];
  decks: readonly DeckInfo[];
  diagrams: readonly DiagramInfo[];
  /** When what was opened lately was opened, in milliseconds, by path. */
  openedAt: Readonly<Record<string, number>>;
}

/** What narrows the list: what was chosen, and the words typed. */
export interface Query extends RecentChoice {
  text: string;
}

export interface Picked {
  items: HomeItem[];
  /** How many things match, shown or not. */
  total: number;
}

export type Entry =
  | { kind: "note"; of: NoteMeta; path: string; modified: number; project: string | null; title: string }
  | { kind: "board"; of: BoardInfo; path: string; modified: number; project: string | null; title: string }
  | { kind: "deck"; of: DeckInfo; path: string; modified: number; project: string | null; title: string }
  | { kind: "diagram"; of: DiagramInfo; path: string; modified: number; project: string | null; title: string };

const shown = (note: NoteMeta) => note.kind !== "journal" && note.kind !== "chat" && note.kind !== "template";

/** Every thing the list may show, one call each: all but Home itself, where it stands. */
function each(src: Omit<Sources, "openedAt">, visit: (entry: Entry) => void): void {
  const home = homePage(src.notes);
  for (const of of openable(src.notes)) if (shown(of) && of !== home) visit({ kind: "note", of, path: of.path, modified: of.modified, project: of.project, title: of.title });
  for (const of of src.boards) visit({ kind: "board", of, path: of.path, modified: of.modified, project: of.project, title: of.title });
  for (const of of src.decks) visit({ kind: "deck", of, path: of.path, modified: of.modified, project: of.project, title: of.title });
  for (const of of src.diagrams) visit({ kind: "diagram", of, path: of.path, modified: of.modified, project: of.project, title: of.title });
}

/** What kind of thing an entry is, for the filter. Anything tagged `capture` is a capture. */
export function typeOf(entry: Entry): ItemType {
  if (entry.kind !== "note") return entry.kind;
  if (carries(entry.of, CAPTURES_TAG)) return "capture";
  return entry.of.kind === "card" || entry.of.kind === "highlight" ? "card" : "page";
}

/** How many of each kind there are: a kind that has none is not offered. */
export function countTypes(src: Omit<Sources, "openedAt">): Record<ItemType, number> {
  const counts: Record<ItemType, number> = { page: 0, card: 0, board: 0, deck: 0, diagram: 0, capture: 0 };
  each(src, (entry) => void counts[typeOf(entry)]++);
  return counts;
}

/** Titles in lower case, kept for as long as the thing itself is the same object. */
const lowered = new WeakMap<object, string>();
function lowerTitle(entry: Entry): string {
  let title = lowered.get(entry.of);
  if (title === undefined) {
    title = entry.title.toLowerCase();
    lowered.set(entry.of, title);
  }
  return title;
}

/** 0 for a title that starts with the words typed, 1 for one with a word that does, 2 for one that holds them, -1 for none. */
function score(entry: Entry, text: string): number {
  if (!text) return 0;
  const title = lowerTitle(entry);
  const at = title.indexOf(text);
  if (at < 0) return -1;
  return at === 0 ? 0 : /[\s\-_/([]/.test(title[at - 1]!) ? 1 : 2;
}

interface Scored {
  entry: Entry;
  score: number;
  at: number;
}

/** Whether `a` comes before `b`: the better match, then the newer, then by path so ties stay put. */
const before = (a: Scored, b: Scored): boolean => (a.score !== b.score ? a.score < b.score : a.at !== b.at ? a.at > b.at : a.entry.path < b.entry.path);

export function toItem(entry: Entry, openedAt = 0): HomeItem {
  const base = { path: entry.path, type: typeOf(entry), project: entry.project, at: Math.max(entry.modified, openedAt), opened: openedAt > entry.modified };
  switch (entry.kind) {
    case "note":
      return { ...base, title: titleOf(entry.of), icon: iconOf(entry.of) };
    case "board":
      return { ...base, title: entry.title || "Untitled", icon: lineIcon("board") };
    case "deck":
      return { ...base, title: entry.title || "Untitled", icon: lineIcon("present") };
    case "diagram":
      return { ...base, title: entry.title || "Untitled", icon: lineIcon("diagram") };
  }
}

/** What is at `paths`, in that order, as far as the vault has it and the list could show it. */
export function leftOut(src: Omit<Sources, "openedAt">, paths: readonly string[]): HomeItem[] {
  if (paths.length === 0) return [];
  const found = new Map<string, HomeItem>();
  const wanted = new Set(paths);
  each(src, (entry) => void (wanted.has(entry.path) && found.set(entry.path, toItem(entry))));
  return paths.flatMap((path) => found.get(path) ?? []);
}

/** The `limit` things to show for `query`, and how many match in all. */
export function pick(src: Sources, query: Query, limit: number): Picked {
  const text = query.text.trim().toLowerCase();
  const kinds = new Set(query.kinds);
  const projects = new Set(query.projects);
  const out = new Set(query.out);
  const matches = (entry: Entry): number => {
    if (projects.size > 0 && !projects.has(entry.project ?? NO_PROJECT)) return -1;
    if (kinds.size > 0 && !kinds.has(typeOf(entry))) return -1;
    if (query.tags.length > 0 && !(entry.kind === "note" && query.tags.some((tag) => carries(entry.of, tag)))) return -1;
    if (query.mine && src.openedAt[entry.path] === undefined) return -1;
    return out.has(entry.path) ? -1 : score(entry, text);
  };

  const best: Scored[] = [];
  let total = 0;
  each(src, (entry) => {
    const s = matches(entry);
    if (s < 0) return;
    total++;
    const mine = { entry, score: s, at: Math.max(entry.modified, src.openedAt[entry.path] ?? 0) };
    if (best.length >= limit && !before(mine, best[best.length - 1]!)) return;
    let at = best.length;
    while (at > 0 && before(mine, best[at - 1]!)) at--;
    best.splice(at, 0, mine);
    if (best.length > limit) best.pop();
  });
  return { items: best.map((s) => toItem(s.entry, src.openedAt[s.entry.path])), total };
}
