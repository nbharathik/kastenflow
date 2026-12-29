// What the line at the top of Home finds while something is typed: pages,
// whiteboards, decks, diagrams and PDFs by their name. Pure.

import type { BoardInfo, DeckInfo, DiagramInfo, NoteMeta, SourceInfo } from "../../lib/vault/types";
import { lineIcon } from "../../ui/glyph";
import { iconOf, titleOf } from "../workspace/names";
import { rankTitles, score } from "../workspace/overlays/match";

export const MOST_FOUND = 5;
/** One letter finds everything. */
const SHORTEST = 2;
/** Longer than this it is something written down, not a name looked for. */
const LONGEST = 60;

export interface Found {
  path: string;
  title: string;
  icon: string;
  /** "Deck", "Whiteboard"; null for a page. */
  kind: string | null;
}

export interface FindIn {
  notes: readonly NoteMeta[];
  boards: readonly BoardInfo[];
  decks: readonly DeckInfo[];
  diagrams: readonly DiagramInfo[];
  pdfs: readonly SourceInfo[] | null;
  /** Opened lately, the last one first. */
  recent: readonly string[];
}

export function findThings(typed: string, { notes, boards, decks, diagrams, pdfs, recent }: FindIn): Found[] {
  const words = typed.trim();
  if (words.length < SHORTEST || words.length > LONGEST || words.includes("\n")) return [];
  const others = (list: readonly { path: string; title: string }[], icon: string, kind: string) =>
    list.flatMap(({ path, title }) => {
      const s = score(title, words);
      return s > 0 ? [{ s, found: { path, title: title || "Untitled", icon, kind } }] : [];
    });
  return [
    ...rankTitles(notes, words, MOST_FOUND, recent).map(({ note, s }) => ({ s, found: { path: note.path, title: titleOf(note), icon: iconOf(note), kind: null as string | null } })),
    ...others(decks, lineIcon("present"), "Deck"),
    ...others(boards, lineIcon("board"), "Whiteboard"),
    ...others(diagrams, lineIcon("diagram"), "Diagram"),
    ...others(pdfs ?? [], lineIcon("book"), "PDF"),
  ]
    // Equal ones keep this order: pages first.
    .sort((a, b) => b.s - a.s)
    .slice(0, MOST_FOUND)
    .map(({ found }) => found);
}
