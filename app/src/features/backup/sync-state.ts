// How the sync with the backup stands: one state, one short label, one plain
// sentence and one thing to do. The status bar, the sidebar's foot, the panel,
// Settings and the health page all show this, so they never differ. Pure, so
// every state can be tested.

import { relativeTime } from "../../lib/dates";
import type { BackupStatus } from "../../lib/vault/backup-types";
import type { BackupFileStatus, VaultStatus } from "../../lib/vault/status-types";

export type SyncStateName = "off" | "upToDate" | "pending" | "syncing" | "offline" | "attention";

/** What the person can do about it (sync-actions.ts does it). */
export type SyncActionId = "history" | "setUp" | "publicRepo" | "confirm" | "lostHistory" | "signIn" | "clashes" | "folder" | "sync";

export interface SyncAction {
  id: SyncActionId;
  label: string;
}

/** The colour that goes with it: grey, green, amber, red. */
export type Tone = "off" | "ok" | "stale" | "failing";

/** How something stands, in words. */
export type Said = { tone: Tone; label: string; detail: string };

export interface SyncState extends Said {
  state: SyncStateName;
  action: SyncAction | null;
}

/** The part of the vault's status that counts. */
export type SyncFacts = Pick<VaultStatus, "history" | "remote" | "backup" | "backupFile"> & { pending?: number };

const DAY = 24 * 60 * 60 * 1000;

export const ATTENTION = "Needs attention";

/** Why a public repository stops the sync, and one that lost history. The buttons to choose with stand under these words. */
export const PUBLIC_WHY = "The repository is public, so anyone can read your notes. Nothing is sent until you choose.";
export const LOST_WHY = "The backup is missing some of your history. This computer still has all of it.";

const AGAIN: SyncAction = { id: "sync", label: "Try again" };
const NOW: SyncAction = { id: "sync", label: "Sync now" };

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

/** "3 changes". */
export const changes = (n: number): string => plural(n, "change");

/** How many files are in no backup: too big for GitHub, or not readable. */
export const leftOut = (facts: Pick<VaultStatus, "backup"> | null, backup: BackupStatus | null): number => (backup?.skipped?.length ?? 0) + (facts?.backup.leftOut?.length ?? 0);

/** ", 1 file left out", after a word that all is well; nothing when none is. */
export const butLeftOut = (n: number): string => (n > 0 ? `, ${plural(n, "file")} left out` : "");

/** The repository is public and nobody said they want that, so nothing is sent. */
export const pausedAsPublic = (backup: BackupStatus | null): boolean => backup?.visibility === "public" && backup.paused;

/** When this computer and the backup last held the same, as far as anybody knows. */
export function lastSynced(facts: Pick<VaultStatus, "backup">, backup: BackupStatus | null): number | null {
  const last = Math.max(facts.backup.lastSync ?? 0, facts.backup.lastPush ?? 0, backup?.lastBackupAt ? Date.parse(backup.lastBackupAt) : 0);
  return last > 0 ? last : null;
}

/** "Synced 2 minutes ago", or that it never was. */
export const syncedWords = (last: number | null, now = Date.now()): string => (last ? `Synced ${relativeTime(last, now)}` : "Not synced yet");

/** Whether the engine's sentence is about the sign-in, which signing in again puts right. */
const aboutSignIn = (why: string) => /nobody is signed in|no longer takes the sign-in|did not take the sign-in/i.test(why);

const attention = (detail: string, action: SyncAction, tone: Tone = "stale"): SyncState => ({ state: "attention", tone, label: ATTENTION, detail, action });

/** Backup files in a folder, where there is no repository to sync with. */
function fromFile(file: BackupFileStatus, but: string, now: number): SyncState {
  const last = file.lastWritten ? `Backed up to a file ${relativeTime(file.lastWritten, now)}` : "No backup file yet";
  const open: SyncAction = { id: "folder", label: "Backup files" };
  switch (file.state) {
    case "ok":
      return { state: "upToDate", tone: "ok", label: `${last}${but}`, detail: file.path ?? "", action: null };
    case "stale":
      return { state: "attention", tone: "stale", label: last, detail: "The newest backup file is over a day old.", action: open };
    case "failing":
      return { state: "attention", tone: "failing", label: "Backup file failing", detail: file.lastError ?? "Writing the backup file failed.", action: open };
    default:
      return { state: "pending", tone: "off", label: last, detail: "The first backup file is written once the vault is quiet.", action: null };
  }
}

/** The most urgent thing first: what stops the sync until the person decides, then what is going on, then what went wrong, then what waits. */
export function syncStateOf(facts: SyncFacts, backup: BackupStatus | null, clashes = 0, now = Date.now()): SyncState {
  const { backup: remote } = facts;
  if (!facts.history) return { state: "off", tone: "off", label: "History is off", detail: "Turn history on in Settings to keep every version and to sync.", action: { id: "history", label: "Open settings" } };
  if (remote.state === "off") {
    if (facts.backupFile) return fromFile(facts.backupFile, butLeftOut(leftOut(facts, backup)), now);
    return { state: "off", tone: "off", label: "Sync is off", detail: "Your notes and their history are on this computer only.", action: { id: "setUp", label: "Set up sync" } };
  }

  if (pausedAsPublic(backup)) return attention(PUBLIC_WHY, { id: "publicRepo", label: "Choose" }, "failing");
  if (remote.state === "unconfirmed") {
    return attention(`This vault's settings name ${facts.remote ?? "a repository"}. Nothing is sent there from this computer until you say so.`, { id: "confirm", label: "Sync there" });
  }
  if (backup?.lostHistory) return attention(LOST_WHY, { id: "lostHistory", label: "Choose" });

  if (remote.syncing) return { state: "syncing", tone: "ok", label: "Syncing", detail: "Sending your changes and bringing in the others.", action: null };

  // Counted in the same look as `pending`: the richer status is read a moment later, and would leave a gap that says all is sent.
  const waiting = (remote.unpushed ?? backup?.unpushed ?? 0) + (facts.pending ? 1 : 0);
  if (remote.offline) {
    const kept = waiting > 0 ? `${changes(waiting)} ${waiting === 1 ? "is" : "are"} kept on this computer until then.` : "Everything is saved on this computer.";
    return { state: "offline", tone: "off", label: "Offline, will sync later", detail: kept, action: null };
  }

  const last = lastSynced(facts, backup);
  const others: SyncState = { state: "pending", tone: "stale", label: "Changes from another computer", detail: "Another computer sent changes this one does not have yet.", action: NOW };
  // Refused only because the others' changes come first: nothing is broken.
  if (remote.behind) return others;
  // The engine says "failing" after hours, as most failures pass by themselves. A first sync that did not work is told at once.
  const neverWorked = !last && remote.failures > 0;
  if (neverWorked || (remote.state === "failing" && (remote.lastError || remote.failures > 0))) {
    const why = remote.lastError ?? "The last tries to sync did not go through.";
    return attention(why, aboutSignIn(why) ? { id: "signIn", label: "Sign in again" } : AGAIN, "failing");
  }
  if (clashes > 0) {
    const where = clashes === 1 ? "A page was" : `${clashes} pages were`;
    return attention(`${where} changed on two computers in the same lines. Both versions are kept.`, { id: "clashes", label: `Settle ${plural(clashes, "page")}` });
  }
  if (!last) return { state: "pending", tone: "stale", label: "Not synced yet", detail: "The first sync starts by itself in a moment.", action: NOW };
  // The engine goes by the last time something was sent; a sync that found nothing to send counts too.
  if ((remote.state === "stale" || remote.state === "failing") && now - last > DAY) return attention("The last sync is over a day old.", NOW);

  const synced = `${syncedWords(last, now)}.`;
  if (waiting > 0) return { state: "pending", tone: "ok", label: `${changes(waiting)} waiting`, detail: synced, action: NOW };
  if (remote.unpushed === undefined && backup?.waiting) return { state: "pending", tone: "ok", label: "Changes waiting", detail: synced, action: NOW };
  return { state: "upToDate", tone: "ok", label: `Up to date${butLeftOut(leftOut(facts, backup))}`, detail: synced, action: null };
}
