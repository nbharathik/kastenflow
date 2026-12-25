// Moving notes in (kasten-core `import`): what importing a folder would
// write, the import itself as one commit, and undoing one commit.

import type { Undone } from "./types";

export type ImportKind = "obsidian" | "markdown" | "notion" | "logseq" | "roam" | "evernote" | "heptabase" | "bundle";

/** What a bundle's import had to settle because the vault has the same thing already. */
export type ImportConflictKind = "project" | "id" | "asset" | "source" | "tag" | "key";

export interface ImportConflict {
  kind: ImportConflictKind;
  /** The thing, such as a folder, a file name, a tag or a citation key. */
  what: string;
  /** What the import does about it, in a sentence. */
  resolution: string;
}

export interface ImportOptions {
  /** What the folder is; found from its files when left out. */
  kind?: ImportKind;
  /** The new project's title; the folder's name when left out. */
  project?: string;
}

/** What an import writes, before or after. */
export interface ImportSummary {
  kind: ImportKind;
  project: string;
  projectPath: string;
  /** Pages and cards. */
  notes: number;
  /** Journal days made, and days already here that get imported ones added. */
  days: number;
  daysAppended: number;
  boards: number;
  /** Attachments and PDFs. */
  files: number;
  /** How many of the files are pictures. */
  pictures?: number;
  /** To-dos in the notes and days. */
  todos?: number;
  /** Tag schemas, from Notion databases. */
  tags: number;
  /** What reads differently here, though nothing of it is lost, in sentences. */
  changes?: string[];
  /** What did not come across as it was, in sentences. */
  warnings: string[];
  /** What the import settled because the vault had the same thing already (bundles only). */
  conflicts?: ImportConflict[];
  /** Set when the same folder came in before: only what is new comes in now. */
  before?: ImportedBefore | null;
  /** The page that lists the changes and warnings in full. */
  reportPath?: string | null;
}

/** The earlier import of the same folder. */
export interface ImportedBefore {
  /** The day it last came in. */
  day: string;
  /** Notes, days, boards and files already here, left as they are. */
  same: number;
  /** Of those counted, the ones written anew: they changed in the folder, and nobody touched them here. */
  updated: number;
}

/** How far a look or an import is. While it is `saving`, it can no longer be stopped. */
export interface ImportProgress {
  stage: "unpacking" | "reading" | "preparing" | "writing" | "saving";
  done: number;
  total: number;
}

export interface Imported {
  summary: ImportSummary;
  /** The import's commit, to undo it by; null in a vault without history, or when nothing was new. */
  commit: string | null;
}

export interface ImportOps {
  /** What importing the folder (or export file) at `source` would write, writing nothing. */
  planImport(source: string, options: ImportOptions): Promise<ImportSummary>;
  /** Imports the folder into a new project, as one commit. */
  importNotes(source: string, options: ImportOptions): Promise<Imported>;
  /** Stops the look, the import or its undo under way, which then fails with nothing changed. */
  cancelImport(): Promise<void>;
  /** Hears how far a look, an import or its undo is; returns how to stop hearing. */
  onImportProgress(heard: (progress: ImportProgress) => void): () => void;
  /** Reverts one commit as a new commit. `watched`, for an import: how far it is is heard, and it can be stopped, as the import could. */
  undoCommit(commit: string, watched?: boolean): Promise<Undone>;
}
