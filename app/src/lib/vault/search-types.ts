// The search box and the search view: the shapes of kasten-core's `find_notes`,
// `find_passages` and `search_old_text` (serde, camelCase) and their calls.

import type { DraftRule } from "./draft-rule";

/** A part of a text: from, to. */
export type Span = [number, number];

export interface FindRequest {
  /** What was typed, with its filters (`tag:`, `project:`, `after:`…). */
  query: string;
  limit?: number;
  /** Paths opened lately, the last one first: they come a little higher. */
  recent?: string[];
}

/** A note that was found, with what to light in its title and text. */
export interface Found {
  path: string;
  title: string;
  icon: string | null;
  kind: string;
  project: string | null;
  /** The words around the first match in the text; empty when only the title matched. */
  snippet: string;
  titleMarks: Span[];
  snippetMarks: Span[];
  /** The heading the snippet stands under, or is. */
  heading: string | null;
  /** It holds most of the words, not all of them. */
  near: boolean;
}

export interface FoundNotes {
  hits: Found[];
  /** The query with its misspelt words put right, when that was searched for instead. */
  meant: string | null;
  more: boolean;
}

/** A place in a note that matches. */
export interface Passage {
  /** The line of the note's body, from 0. */
  line: number;
  text: string;
  marks: Span[];
  heading: string | null;
}

/** Text that history holds and its note no longer does. */
export interface OldText {
  /** Where the note is now, or was last. */
  path: string;
  title: string;
  /** The note is in the trash, or only in history. */
  gone: boolean;
  /** The removed text, as it was written. */
  text: string;
  marks: Span[];
  /** The commit that took it out, and when (milliseconds). */
  commit: string;
  removed: number;
  /** The last commit that still has it. */
  before: string;
  /** The agent that took it out; null for a person. */
  by: string | null;
}

export interface OldTextState {
  on: boolean;
  /** All of history has been read. */
  ready: boolean;
  read: number;
  total: number;
}

export interface SearchOps {
  /** The notes that fit what was typed, the best first. */
  findNotes(request: FindRequest): Promise<FoundNotes>;
  /** The matching places inside one note. */
  findPassages(path: string, query: string, limit?: number): Promise<Passage[]>;
  /** Removed text that matches, the last removed first. */
  searchOldText(query: string, limit?: number): Promise<OldText[]>;
  oldTextState(): Promise<OldTextState>;
  /** Turns the search in old versions on or off. Off drops its index, never history. */
  setOldText(on: boolean): Promise<OldTextState>;
}

/** What a call about a draft does, for each call of `SearchOps`. */
export const SEARCH_RULES = {
  findNotes: "pass",
  findPassages: "pass",
  searchOldText: "pass",
  oldTextState: "pass",
  setOldText: "pass",
} as const satisfies Record<keyof SearchOps, DraftRule>;
