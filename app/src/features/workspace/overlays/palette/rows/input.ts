// All that the rows of the box are made from. `use-input.ts` gathers it from
// the stores; the functions beside it make the groups and read nothing else
// but the commands that are there and the person's keys.

import type { BoardInfo, DeckInfo, DiagramInfo, NoteMeta, SlidesFound, SourceInfo, TaskRow, ThingHit } from "../../../../../lib/vault/types";
import type { FoundNotes } from "../../../../../lib/vault/search-types";
import type { MeaningApi, NearNote } from "../../../../meaning/client";
import type { PaletteGroup } from "../types";
import type { Keep } from "./keep";

/** Notes found by meaning, once asked for: null while they are looked for. */
export interface ByMeaning {
  query: string;
  found: readonly NearNote[] | null;
  error: string | null;
}

export interface PaletteInput {
  /** What the box holds, as typed. */
  query: string;
  notes: readonly NoteMeta[];
  boards: readonly BoardInfo[];
  decks: readonly DeckInfo[];
  diagrams: readonly DiagramInfo[];
  /** The PDFs; null until read. */
  sources: readonly SourceInfo[] | null;
  /** The vault's to-dos; null until read. */
  tasks: readonly TaskRow[] | null;
  /** Paths opened lately, the last one first. The open one is among them. */
  recent: readonly string[];
  /** What the core found, for `foundFor`: while a newer search is on its way it is the answer to the one before. */
  found: FoundNotes | null;
  foundFor: string;
  /** The slides that hold the words; null until they are found. */
  slides?: SlidesFound | null;
  /** The things on whiteboards and in diagrams whose words match. */
  things?: readonly ThingHit[];
  /** The words picked in the page as the box opened. */
  picked: string | null;
  /** The path of what is open in front: a page, whiteboard, deck or diagram. */
  open: string | null;
  /** The page open in front, when it is a page. */
  here: NoteMeta | undefined;
  /** The searches run lately in this vault, the last one first. */
  searches: readonly string[];
  /** Search by meaning: what it found when asked, and how to ask. No `askMeaning` where there is none. */
  meaning?: ByMeaning | null;
  askMeaning?(query: string): void;
  /** Keeps the words after a `+`. */
  keep: Keep;
  /** Now, in milliseconds: "yesterday" is counted from it. */
  now: number;
}

/** What `usePaletteInput(query, options)` can be told. */
export interface PaletteOptions {
  /** The words picked in the page; read from the page as the box opens when left out. */
  picked?: string | null;
  meaning?: MeaningApi;
}

/** What it gives back. */
export interface PaletteList {
  groups: PaletteGroup[];
  /** The search for what is typed has not answered yet. */
  pending: boolean;
  /** The query with its misspelt words put right, when that was searched for. */
  meant: string | null;
}
