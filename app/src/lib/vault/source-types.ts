// Sources and highlights as the core keeps them (crates/kasten-core/src/
// sources): PDFs in sources/, each with a sidecar of highlights. Rectangles
// are in PDF user space, [x1, y1, x2, y2] in points from the page's bottom
// left, as pdf.js converts them.

import type { NoteFile } from "./types";

/** The colours a highlight comes in (kasten-core `COLORS`). */
export const HIGHLIGHT_COLORS = ["yellow", "green", "blue", "pink", "purple"] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

export type PdfRect = [number, number, number, number];

export interface SourceInfo {
  path: string;
  /** The name it was imported under, or its file name. */
  title: string;
  highlights: number;
  bytes: number;
  modified: number;
  /** The address it was fetched from, when it came from the web. */
  url?: string | null;
  /** Why its highlights file cannot be read; the PDF itself still opens. */
  problem?: string | null;
}

export interface Highlight {
  id: string;
  /** From 1. */
  page: number;
  rects: PdfRect[];
  /** The quoted text, as selected. */
  text: string;
  /** One of HIGHLIGHT_COLORS, or what another tool wrote. */
  color: string;
  comment: string | null;
  /** The id of its highlight card, once made. */
  cardId: string | null;
  created: string | null;
  /** The path of its card, while that note exists. */
  card: string | null;
  /** The id of the first part, when the passage runs over several pages: its parts are one highlight to the reader. */
  group?: string | null;
}

export interface NewHighlight {
  page: number;
  rects: PdfRect[];
  text: string;
  color: HighlightColor;
  comment?: string | null;
}

/** Each field given replaces the old value; an empty comment removes it. */
export interface HighlightEdit {
  color?: HighlightColor;
  comment?: string;
}

export interface SourceHighlights {
  source: SourceInfo;
  highlights: Highlight[];
}

/** Where a renamed PDF is now, and how many notes had their links to it follow. */
export interface SourceRenamed {
  path: string;
  title: string;
  relinked: string[];
  /** The change, for Undo; null when nothing changed. */
  commit: string | null;
}

/** A heading of the PDF's outline, for the notes page: the highlights from its page on go under it. */
export interface SourceChapter {
  title: string;
  page: number;
  depth: number;
}

/** The notes page of a PDF: how many highlights it gained, and whether it was made just now. */
export interface SourceNotes {
  note: NoteFile;
  added: number;
  created: boolean;
  /** The change, for Undo; null when there was nothing new. */
  commit: string | null;
}

/** A PDF fetched from the web; `already` when the same file was in the vault. */
export interface FetchedSource {
  path: string;
  already: boolean;
}

/** The vault client's part for sources (commands/sources.rs). */
export interface SourceOps {
  /** Keeps a PDF in sources/ and returns its path; the same bytes are reused. */
  importSource(name: string, bytes: Uint8Array): Promise<string>;
  /** A source's bytes, for the reader. */
  readSource(path: string): Promise<Uint8Array>;
  sources(): Promise<SourceInfo[]>;
  highlights(source: string): Promise<Highlight[]>;
  /** Every source with its highlights, by title. */
  allHighlights(): Promise<SourceHighlights[]>;
  addHighlight(source: string, highlight: NewHighlight): Promise<Highlight>;
  editHighlight(source: string, id: string, edit: HighlightEdit): Promise<Highlight>;
  removeHighlight(source: string, id: string): Promise<void>;
  /** One passage over several pages, or many marks from another app: all in one change. `linked` makes them parts of one highlight. */
  addHighlights(source: string, highlights: NewHighlight[], linked: boolean): Promise<Highlight[]>;
  /** Puts highlights just removed back as they were, with their ids, comments and cards. */
  putBackHighlights(source: string, highlights: Highlight[]): Promise<void>;
  /** Corrects quotes whose words were glued together at line ends: only where nothing but spaces and hyphens differs. Returns every highlight. */
  rereadHighlights(source: string, texts: { id: string; text: string }[]): Promise<Highlight[]>;
  /** Gives a PDF another title and file name; its highlights file, its cards and the links to it follow. */
  renameSource(source: string, title: string): Promise<SourceRenamed>;
  /** Moves a PDF with its highlights file to the trash; returns where it went. */
  trashSource(source: string): Promise<string>;
  /** Puts a trashed PDF back; returns its path. */
  restoreSource(trashed: string): Promise<string>;
  /** Gathers a PDF's highlights on a page of notes under its chapters, or adds the ones it does not have yet. `date` is the local day. */
  sourceNotes(source: string, chapters: SourceChapter[], date: string): Promise<SourceNotes>;
  /** Fetches the PDF at a web address into sources/. `title` names it when neither the site nor the address does. */
  fetchSource(url: string, title?: string): Promise<FetchedSource>;
  /** The highlight's card, made on first asking in the Inbox. `date` is the local day. */
  highlightCard(source: string, id: string, date: string): Promise<NoteFile>;
}
