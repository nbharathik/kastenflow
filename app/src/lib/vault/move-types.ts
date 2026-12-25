// Text that moves between pages: blocks of a page moved to a page of their own
// or to the end of another, and pages merged into one (the shapes of
// kasten-core's reshape ops, serde camelCase) and the calls the app makes.
// Each call is one change that Undo takes back whole.

import type { DraftRule } from "./draft-rule";
import type { NoteFile, NoteMeta } from "./note-types";

/** Lines of the page's body (without frontmatter), from 0, both included; neighbours in one place. */
export interface BlockLines {
  from: number;
  to: number;
}

/** A new page with this title (a sub-page, where the page holds any), or the end of the page at this path. */
export type MoveTo = { title: string } | { path: string };

export interface MovedBlocks {
  /** The page the blocks left, with a link in their place. */
  note: NoteFile;
  /** The page they are in now. */
  page: NoteMeta;
  /** Other notes whose links now go to that page. */
  relinked: string[];
  /** The one commit of the change, for its Undo (`undoCommit`); null when none was made. */
  commit: string | null;
}

export interface MergedNotes {
  /** The page the others were merged into. */
  note: NoteFile;
  /** Where the merged pages are now, in the trash. */
  trashed: string[];
  relinked: string[];
  /** The one commit of the change, for its Undo (`undoCommit`); null when none was made. */
  commit: string | null;
}

export interface MoveOps {
  /** Moves the blocks on `lines` to `to`. `base` is the hash of the note as saved when the lines were counted: a page that changed since is refused and nothing is written. */
  moveBlocks(path: string, base: string, lines: BlockLines, to: MoveTo): Promise<MovedBlocks>;
  /** Puts the text of the pages at `from` at the end of `into`, each under its title, and moves those pages to the trash. */
  mergeNotes(into: string, from: string[]): Promise<MergedNotes>;
}

/** What a call about a draft does. Either page can be a draft, not only the first one named, so the draft layer does both itself. */
export const MOVE_RULES = {
  moveBlocks: "own",
  mergeNotes: "own",
} as const satisfies Record<keyof MoveOps, DraftRule>;
