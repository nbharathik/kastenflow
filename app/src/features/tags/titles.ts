// The titles of the notes that relations name: a relation holds ids, and a
// person filters and sorts by what they read. The core does the same
// (`tag_query/titles.rs`).

import type { NoteMeta, PropDef } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";

export type Titles = ReadonlyMap<string, string>;

export const NO_TITLES: Titles = new Map();

const kept = new WeakMap<readonly NoteMeta[], Titles>();

/** Each note's title by its id and by its path; one map per list of notes. */
export function titlesOf(notes: readonly NoteMeta[]): Titles {
  const known = kept.get(notes);
  if (known) return known;
  const out = new Map<string, string>();
  for (const note of notes) {
    const title = titleOf(note);
    if (note.id) out.set(note.id, title);
    out.set(note.path, title);
  }
  kept.set(notes, out);
  return out;
}

/** `value` as it is read: a relation's notes by title, one that names no note
 * as written, and any other property's value as it is. */
export function shownValue(value: unknown, def: PropDef | undefined, titles: Titles): unknown {
  if (def?.type !== "relation" || titles.size === 0) return value;
  const named = (v: unknown) => (typeof v === "string" ? (titles.get(v.trim()) ?? v) : v);
  return Array.isArray(value) ? value.map(named) : named(value);
}
