// Slide decks as the vault holds them. A deck's text belongs to the Slides
// editor's engine, which reads and writes it; the vault only stores it.

/** A deck in lists. */
export interface DeckInfo {
  path: string;
  title: string;
  project: string | null;
  slides: number;
  modified: number;
  size: number;
  /** It is the deck that holds the slides kept for use again (found by a mark in its file, whatever it is called). */
  kept?: true;
  /** Why the deck can't be read, when it can't: it is still listed. */
  problem: string | null;
}

/** A deck as it is on disk, with the hash a save brings back. */
export interface DeckFile {
  path: string;
  text: string;
  hash: string;
  modified: number;
}

/** A kind of thing a slide can be looked for by. */
export type SlideHas = "chart" | "picture" | "formula" | "table" | "animation";

/** What to look for among the slides of every deck. */
export interface SlideQuery {
  /** The words, all of them wanted. None: the slides of the decks changed last. */
  query: string;
  /** Only decks of this project (its folder name). */
  project?: string | null;
  /** Not the slides of this deck: the one they are looked for from. */
  except?: string;
  /** Only slides with all of these on them. */
  has?: SlideHas[];
  /** At most this many slides (60 when left out, 500 at most). */
  limit?: number;
}

/** A part of a text: from, and up to but not with. */
export type TextRange = [from: number, to: number];

/** A slide that was found. */
export interface SlideHit {
  id: string;
  /** Its place in the deck, from 1. */
  number: number;
  /** Its title, else the first words on it; empty when it has none. */
  title: string;
  titleRanges: TextRange[];
  /** The words around the first match, or the first words of the slide. */
  snippet: string;
  ranges: TextRange[];
  /** The snippet is from the notes. */
  inNotes: boolean;
  has: SlideHas[];
  /** The other slides found that say and show the same, the latest changed deck's first: this one is the newest of them. */
  copies: SlideCopy[];
}

/** Where a slide with the same content is. */
export interface SlideCopy {
  path: string;
  deckTitle: string;
  modified: number;
  of: number;
  id: string;
  number: number;
}

/** The slides found in one deck, the best first. */
export interface DeckHits {
  path: string;
  title: string;
  project: string | null;
  modified: number;
  /** How many slides the deck has. */
  of: number;
  slides: SlideHit[];
}

export interface SlidesFound {
  decks: DeckHits[];
  /** How many slides match, the ones past the limit too; slides that say and show the same count once. */
  total: number;
  /** Decks that are not read yet: ask again for what they hold. */
  waiting: number;
}

/** One deck of a save of several: the text it is to hold, and the hash of the file as it was when that text was worked out. */
export interface DeckEdit {
  path: string;
  baseHash: string;
  text: string;
}

/** Several decks to save together, with the one line that says why in the history. */
export interface SaveDecksRequest {
  message: string;
  edits: DeckEdit[];
}

/** What moving a deck did. */
export interface DeckMoved {
  /** Where the deck is now. */
  path: string;
  /** Every file that moved, old and new path: the deck, then the scripts beside it. Empty when it was there already. */
  moves: [string, string][];
  /** The pages and boards whose links were rewritten. */
  relinked: string[];
  /** The commit it made: Undo takes it back whole (`undoCommit`). Null in the browser preview, and when nothing moved. */
  commit: string | null;
}

/** What saving several decks did. */
export interface DecksSaved {
  /** The commit it made: Undo takes it back whole (`undoCommit`). Null in the browser preview, and when no deck changed. */
  commit: string | null;
  /** The decks that were written; one that already held the text it was given is not among them. */
  paths: string[];
}

/** A layout kept for every deck, in lists (`templates/layouts/`). */
export interface LibraryLayout {
  path: string;
  /** The entry's own id, which a copy in a deck remembers it by. */
  id: string;
  label: string;
  slots: number;
  modified: number;
  size: number;
  /** Why the file can't be used, when it can't: it is still listed. */
  problem: string | null;
}

/** A library file as it is on disk. */
export interface LibraryLayoutFile {
  path: string;
  text: string;
  hash: string;
  modified: number;
}

/** What keeping a layout in the library did. */
export interface LibraryLayoutSaved {
  path: string;
  id: string;
  /** A file with the same id was there and now holds the new text. */
  replaced: boolean;
  /** Nothing was written: the file already held this text. */
  unchanged: boolean;
}

/** A brand kit file as it is on disk. */
export interface BrandKitFile {
  path: string;
  /** The project it belongs to; null for the vault's own. */
  project: string | null;
  text: string;
  hash: string;
  modified: number;
}

/** The person's own maths commands (`\newcommand` lines) as they are on disk; both are empty while there is no file. */
export interface MathMacros {
  text: string;
  /** What a save is written against. */
  hash: string;
}

/** `changed`: the file was changed since it was read, so nothing was written; `file` is what it says now. */
export type MathMacrosSaved = { kind: "saved" | "changed"; file: MathMacros };

/** What was said on each slide of a deck, by the slide's id: the sound's file, its length and when the clicks came, in milliseconds. */
export interface DeckVoice {
  slides: Record<string, { file: string; ms: number; clicks?: number[] }>;
}

/** What keeping a brand kit did. */
export interface BrandKitSaved {
  path: string;
  replaced: boolean;
  /** Nothing was written: the file already held this text. */
  unchanged: boolean;
}

/** What the core's refusal says when a deck differs from the one that was looked at. */
const STALE = "changed since you looked";

/** Whether a failed save of several decks was refused because a deck changed since it was looked at: nothing was written, and the person should look again. */
export function saveDecksWasStale(error: unknown): boolean {
  return (error instanceof Error ? error.message : String(error)).includes(STALE);
}

/** What saving a deck did. */
export type DeckSaved =
  | { status: "written"; deck: DeckFile }
  | { status: "unchanged"; deck: DeckFile }
  /** The file changed since it was read: the text went to `copy` and `deck` is the file as it is. */
  | { status: "conflict"; copy: string; deck: DeckFile };
