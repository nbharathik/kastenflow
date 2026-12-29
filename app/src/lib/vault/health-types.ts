// Health: one read-only report on the vault (its files, index, history,
// backup, proposals and trash; the shapes of kasten-core's health op, serde
// camelCase) and the call the app makes. The desktop app adds what only it
// knows: the backup folder, search by meaning and its own version.

import type { DraftRule } from "./draft-rule";
import type { Revision } from "./revision-types";
import type { LeftOut } from "./status-types";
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

/** A second version of a file, left by a save, Get latest or a sync app. */
export interface SecondCopy {
  path: string;
  /** The file it was made from, while that is still there. */
  original: string | null;
  /** What left it, as people know it. */
  by: string;
}

/** What a `.git` folder holds that can start programs or read files elsewhere. */
export interface GitAsks {
  /** The settings and hooks, by name. */
  found: string[];
  /** Stands for all of it, so an answer is only for what was seen. */
  mark: string;
}

/** What is wrong with the history: the rest of "History is off: …". */
export interface HistoryTrouble {
  what: string;
  /** False when new versions are still kept and only the backup cannot take them. */
  off?: boolean;
  /** Nothing is damaged: the vault's `.git` folder can start programs, and the person says first whether it may. */
  asks?: GitAsks;
}

/** What changed while the app was closed, as one entry in the history. */
export interface WhileAway {
  commit: string;
  files: number;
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

export interface FailedAutomation {
  path: string;
  title: string;
  problem: string;
  /** Milliseconds since the Unix epoch. */
  when: number;
}

/** What trying the backup found: restored into a folder of its own, compared with the vault, and deleted. */
export interface BackupTrial {
  /** Milliseconds since the Unix epoch. */
  at: number;
  /** The repository the vault syncs to, or the newest backup file. */
  from: "backup" | "file";
  /** Files that came back. */
  files: number;
  /** Those of them that are changed, moved or trashed in the vault since. */
  changed: number;
  /** What did not come back; empty when all is there. */
  problems: string[];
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
    /** Why it is off though the vault has one. */
    trouble?: HistoryTrouble | null;
    /** The backup confirmed on this computer can bring it back. */
    inBackup?: boolean;
  };
  backup: BackupStatus;
  backupFile: BackupFileStatus | null;
  /** What the last trial of the backup found. */
  trial?: BackupTrial | null;
  /** Proposals waiting for review. */
  proposals: number;
  trash: { items: number; bytes: number };
  /** The second copies the vault holds, by path. */
  conflicts: string[];
  /** The same, with what each is a copy of and what left it. */
  copies?: SecondCopy[];
  /** Notes that are in no list and no search, and why. */
  unlisted?: LeftOut[];
  /** Notes the person's own `.gitignore` keeps out of history, so out of the backup too. */
  keptOut?: string[];
  /** Folders that could not be read. */
  unread?: string[];
  /** False while changes made outside do not show by themselves; they are looked for every few minutes then. */
  watching?: boolean;
  lastCheck: LastCheck | null;
  /** The sync app whose folder holds the vault (OneDrive, Dropbox…), if any. */
  synced: string | null;
  /** The vault's format version. */
  format: number;
  /** The folder backup files go to on this computer (desktop only). */
  backupFolder?: string | null;
  meaning?: MeaningHealth | null;
  /** The automations that are on and whose last run failed (desktop only). */
  automations?: FailedAutomation[];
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
  historyTrouble?: HistoryTrouble | null;
  /** What changed while the app was closed, to tell once. */
  away?: WhileAway | null;
  /** Folders that could not be read. */
  unread?: string[];
  /** Why the settings file is not in force, for as long as it is not: a sentence without its full stop. */
  settings?: string | null;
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
