// Sync with the backup, as the window hears of it: what one sync did, and the
// pages two computers changed in the same place. The Rust side is
// `kasten_core::{sync, clashes}`; the names are the same there.

import type { HeldWhy } from "./backup-types";

/** What one sync did. */
export type SyncAnswer =
  /** Not tried, and why. Nothing was changed or sent. */
  | { result: "held"; why: HeldWhy }
  /** The setting is to ask first, and the backup has changes to take. Nothing was changed or sent. */
  | { result: "available" }
  | {
      result: "synced";
      /** Saved changes that came in from elsewhere, and how many files they changed here. */
      brought: number;
      files: number;
      /** Saved changes that went to the backup. */
      sent: number;
      /** Copies of the other computer's versions, where both changed the same lines. */
      copies: string[];
      /** Settings of the other computer that clashed, kept under `.kasten/conflicts/`. */
      setAside: string[];
      /** The settings that came in let agents do more here than before. */
      agentsFreer?: boolean;
      captured: Captured;
    };

/** What the phone captured and this sync took in. */
export interface Captured {
  /** New notes in the inbox. */
  notes: number;
  /** Lines added to journal days. */
  lines: number;
  /** The history entry that added the lines, for Undo; none when there are several. */
  commit?: string | null;
}

/** A page or file that two computers changed in the same place. */
export interface ClashItem {
  /** The other computer's version, beside this one's. */
  copy: string;
  /** This computer's version. */
  path: string;
  title: string;
  /** `text`: settled place by place. `file` (a board, a deck, a picture): one or the other, or both. */
  kind: "text" | "file";
}

export type ClashPart =
  | { kind: "same"; text: string }
  /** Lines that differ; either side may be empty. */
  | { kind: "lines"; mine: string; theirs: string }
  /** A property that differs; `both` when both values fit in it, as in a list. */
  | { kind: "field"; name: string; mine: string; theirs: string; both: boolean };

export interface ClashView extends ClashItem {
  mineHash: string;
  theirsHash: string;
  /** Empty for a `file`. */
  parts: ClashPart[];
}

export type ClashSide = "mine" | "theirs" | "both";

export interface Settled {
  path: string;
  /** The history entry that holds the choice, for Undo; null without a history. */
  commit: string | null;
}

export interface SyncCommands {
  /** The sync the window makes by itself, when `backup_look_due` says so. */
  backup_look: { args: { unsavedEdits: boolean }; result: SyncAnswer };
  /** Asks for a push soon, as when a page is left. */
  sync_soon: { args: Record<string, never>; result: void };
  sync_now: { args: { unsavedEdits: boolean }; result: SyncAnswer };
  clashes: { args: Record<string, never>; result: ClashItem[] };
  clash: { args: { copy: string }; result: ClashView };
  /** One choice for each part that is not `same`, in order; one choice for a `file`. */
  settle_clash: { args: { copy: string; mineHash: string; theirsHash: string; choices: ClashSide[] }; result: Settled };
}
