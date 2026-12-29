// What an export is made of. A page is read once into an `ExportDoc`: a tree of plain blocks in which every live thing (a database, a
// deck, a whiteboard, a smart page) has already been replaced by what stands for it on paper. The writers (PDF, Word, web page, Markdown)
// know only this, so a new kind of thing needs one answer (`stills/`) and comes out of every way at once.

import type { Block, Page } from "@kastenflow/web-viewer/render";

/** How far an export is, in words for a person ("Reading the pictures"); `total` is 0 where it cannot be counted. */
export interface Progress {
  doing: string;
  done: number;
  total: number;
}

export interface ExportJob {
  /** Aborted when the person cancels. */
  signal?: AbortSignal | undefined;
  progress?: ((now: Progress) => void) | undefined;
}

/** The bytes of a picture, or of a file that goes along. */
export interface Asset {
  bytes: Uint8Array;
  /** `image/png`, `image/jpeg`, `image/svg+xml`, … */
  type: string;
  /** A file name without a folder, unique in its export: `map.png`, `map-2.png`. */
  name: string;
  /** Its size in CSS pixels, when it is a picture and known. */
  width?: number;
  height?: number;
  /** Where it was drawn to be sharp: pixels to a CSS pixel. 1 when absent. */
  scale?: number;
}

export interface ExportComment {
  author: string;
  created: string | null;
  text: string;
  /** The section it stands in ("" for the page as a whole), and the words it is about. */
  section: string;
  quote: string;
}

export interface ExportDoc {
  /** Its path in the vault: how links between the pages of one export find each other. */
  path: string;
  title: string;
  /** An emoji; null when the page has none or a drawn one. */
  icon: string | null;
  /** The language it is written in (`da`, `pt-BR`), when the page or the vault names one. */
  lang: string | null;
  /** How deep it sits below the first page of a project; 0 for a page of its own. */
  depth: number;
  /** Its properties in words, in their order. */
  facts: { name: string; text: string }[];
  /**
   * The page as plain blocks. After `collect` no block is an `embed`, and a picture that is in the export is
   * `{ from: "vault", path }` with `path` a key of `ExportSet.assets`; any other picture has no bytes and is written as its words.
   */
  page: Page;
  comments: ExportComment[];
}

/** Everything one export carries: a page, or the pages of a project or folder in reading order. */
export interface ExportSet {
  title: string;
  lang: string | null;
  docs: ExportDoc[];
  assets: Map<string, Asset>;
  /** What could not come along as it is, each a sentence for a person. */
  missed: string[];
}

export type PageFormat = "pdf" | "word" | "html" | "markdown";
export type Paper = "a4" | "letter";

/** What a person chooses; kept for the next time. */
export interface ExportChoices {
  format: PageFormat;
  theme: "light" | "dark";
  paper: Paper;
  comments: boolean;
  facts: boolean;
}

/** A finished file; `name` may hold folders with `/`. */
export interface OutFile {
  name: string;
  bytes: Uint8Array;
  type: string;
}

/** What a writer makes: one file, or a folder of them called `name`. */
export interface Written {
  /** The file's or the folder's name. */
  name: string;
  files: OutFile[];
}

export type Writer = (set: ExportSet, choices: ExportChoices, job: ExportJob) => Promise<Written>;

/** What stands for a live thing on paper. */
export interface Still {
  /** What it is called. */
  title: string;
  /** What it shows, in a sentence: the picture's description, and what stands there when there is no picture. */
  description: string;
  /** The same thing said in plain blocks (a view of a database as a table), where that keeps what matters. */
  blocks?: Block[];
  /** A sharp picture of it. */
  picture?: Asset;
  /** Pictures its blocks show that were drawn for this export, by the path the blocks name them with. Any other path is a file of the vault. */
  drawn?: ReadonlyMap<string, Asset>;
}
