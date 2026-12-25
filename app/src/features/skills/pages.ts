// The pages and decks that can become a skill, or be an example for one.

import type { DeckInfo } from "../../lib/vault/deck-types";
import type { NoteMeta } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";

export interface Source {
  path: string;
  title: string;
  kind: "page" | "deck";
  modified: number;
}

/** The most rows listed at once: more are found by typing. */
const MOST = 60;
const KINDS = new Set(["page", "card"]);

/** Pages (and decks) whose name holds every word typed, the last changed first. */
export function sourcesFor(notes: readonly NoteMeta[], decks: readonly DeckInfo[], query: string, keep: ReadonlySet<string> = new Set()): Source[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const all: Source[] = [
    ...notes.filter((n) => KINDS.has(n.kind)).map((n) => ({ path: n.path, title: titleOf(n), kind: "page" as const, modified: n.modified })),
    ...decks.filter((d) => !d.problem).map((d) => ({ path: d.path, title: d.title, kind: "deck" as const, modified: d.modified })),
  ].sort((a, b) => b.modified - a.modified);
  const fits = all.filter((s) => words.every((w) => s.title.toLowerCase().includes(w)));
  // What is picked stays in sight, whatever is typed.
  return [...all.filter((s) => keep.has(s.path)), ...fits.filter((s) => !keep.has(s.path)).slice(0, MOST)];
}
