// Health: one read-only report on the vault (its files, index, history,
// backup, proposals and trash; the shapes of kasten-core's health op, serde
// camelCase) and the call the app makes. The desktop app adds what only it
// knows: the backup folder, search by meaning and its own version.

import type { DraftRule } from "./draft-rule";
import type { Revision } from "./revision-types";
import type { BackupFileStatus, BackupStatus } from "./types";

/** How many of each kind of file the vault holds. */
export interface HealthCounts {
  notes: number;
  boards: number;
  decks: number;
  diagrams: number;
  /** PDFs in `sources/`. */
  sources: number;
  /** Files in `assets/`. */
  assets: number;
}

/** The last `verify`, which the core keeps in its cache folder. */
export interface LastCheck {
  /** Milliseconds since the Unix epoch. */
  time: number;
  notes: number;
  boards: number;
  decks: number;
  problems: number;
}

/** Search by meaning, as the desktop app reports it. */
export interface MeaningHealth {
  provider: string | null;
  model: string | null;
  done: number;
  total: number;
  running: boolean;
}

export interface Health {
  /** The change counters now. */
  revision: Revision;
  counts: HealthCounts;
  index: {
    /** Notes the index holds. */
    notes: number;
    /** Files an op wrote that the index could not take yet. */
    unindexed: number;
    /** The index's schema version. */
    schema: number;
  };
  history: {
    on: boolean;
    /** Edits waiting for their commit. */
    pending: number;
    /** Milliseconds since the Unix epoch; null before this session's first commit. */
    lastCommit: number | null;
    /** A git command run by hand is at work: writes wait until it ends. */
    busy: boolean;
  };
  backup: BackupStatus;
  backupFile: BackupFileStatus | null;
  /** Proposals waiting for review. */
  proposals: number;
  trash: { items: number; bytes: number };
  /** `(conflict …)` copies the vault holds, by path. */
  conflicts: string[];
  lastCheck: LastCheck | null;
  /** The sync app whose folder holds the vault (OneDrive, Dropbox…), if any. */
  synced: string | null;
  /** The vault's format version. */
  format: number;
  /** The folder backup files go to on this computer (desktop only). */
  backupFolder?: string | null;
  meaning?: MeaningHealth | null;
  appVersion?: string;
  /** Why the vault's settings file is not in force (it does not parse, or a newer version wrote it); the settings from before stay. */
  configProblem?: string | null;
  /** What went wrong with a file of KastenFlow's own and was put right, or waits for the person: a sentence each, without its full stop. */
  notices?: string[];
}

/**
 * What the status bar shows, and nothing more: the part of `Health` it reads
 * (backup, copies a conflict left, proposals, files the index has not taken).
 * A whole `Health` fits it.
 */
export interface ActivityFacts {
  backup: Health["backup"];
  backupFile: Health["backupFile"];
  proposals: number;
  conflicts: string[];
  index: { unindexed: number };
  notices?: string[];
}

export interface HealthOps {
  /** Looks at the vault and changes nothing. */
  vaultHealth(): Promise<Health>;
  /** The light look the status bar takes after each save: no counts, no trash, no walk of the vault. */
  vaultActivity(): Promise<ActivityFacts>;
  /** Reads the whole vault again, for when the watcher may have missed changes (after a sleep): catches the index up and makes every view load again. Changes no note. */
  rescanVault(): Promise<void>;
}

/** What a call about a draft does, for each call of `HealthOps`. */
export const HEALTH_RULES = {
  vaultHealth: "pass",
  vaultActivity: "pass",
  rescanVault: "pass",
} as const satisfies Record<keyof HealthOps, DraftRule>;
