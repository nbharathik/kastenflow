// The one indicator in the status area. It reads state the window already has:
// each open page's save state, the vault's commit error, and the health report
// (index, external-edit copies, proposals, backup). The most urgent state is
// shown; the others are listed behind it, so nothing is hidden by a calmer word.

import type { ActivityFacts } from "../../lib/vault/health-types";
import { syncStateOf, type SyncState } from "../backup/sync-state";
import type { SaveState } from "../workspace/page/page-session";

export type ActivityState = "saved" | "saving" | "indexing" | "external" | "look" | "proposed" | "stale" | "off" | "failed";

/** Most urgent first. */
export const ACTIVITY_ORDER = ["failed", "off", "look", "external", "proposed", "saving", "indexing", "stale"] as const satisfies readonly ActivityState[];

export const ACTIVITY_LABELS: Record<ActivityState, string> = {
  saved: "Saved",
  saving: "Saving…",
  indexing: "Indexing…",
  look: "Needs a look",
  external: "External changes",
  proposed: "Proposed",
  stale: "Stale",
  off: "History is off",
  failed: "Failed",
};

/** Where a click on the state goes: Settings → Privacy and safety (where the health page is), or Review. */
export type ActivityTarget = "history" | "review";

export interface ActivityInput {
  /** The save state of every page that has one, by path. */
  saves: Readonly<Record<string, SaveState>>;
  /** The last commit or push the core could not finish, if any. */
  commitError: string | null;
  /** The light health look (a whole report fits it); none yet in the first moments, or when the vault has none. */
  health: ActivityFacts | null;
}

export interface Condition {
  state: Exclude<ActivityState, "saved">;
  /** A sentence about it. */
  detail: string;
}

export interface Activity {
  state: ActivityState;
  label: string;
  detail: string;
  /** The other things going on, most urgent first. */
  also: Condition[];
  target: ActivityTarget | null;
}

const TARGETS: Record<ActivityState, ActivityTarget | null> = {
  failed: "history",
  look: "history",
  external: "history",
  proposed: "review",
  stale: "history",
  off: "history",
  saving: null,
  indexing: null,
  saved: null,
};

const many = (n: number, one: string, other: string) => `${n} ${n === 1 ? one : other}`;

/** Everything that is going on, in the order of ACTIVITY_ORDER. */
function conditionsOf({ saves, commitError, health }: ActivityInput): Condition[] {
  const states = Object.values(saves);
  const found: Condition[] = [];
  const failures: string[] = [];
  const unsaved = Object.keys(saves).find((path) => saves[path] === "failed");
  if (unsaved !== undefined) failures.push(`${unsaved} could not be saved. Your edits are still in the window.`);
  const trouble = health?.historyTrouble ?? null;
  const sync = health ? syncOf(health) : null;
  // A history that is off says why itself.
  if (commitError && !trouble) failures.push(`History could not be updated: ${commitError}`);
  if (trouble?.off === false) failures.push(`Nothing is backed up: ${trouble.what}. New versions are kept on this computer only. Click to put it right.`);
  else if (sync?.state === "attention" && sync.tone === "failing") failures.push(sync.detail);
  if (health?.backup.state !== "off" && health?.backupFile?.state === "failing") failures.push(`Backup file is failing: ${health.backupFile.lastError ?? "writing it failed"}`);
  if (failures.length > 0) found.push({ state: "failed", detail: failures.join(" ") });
  if (trouble && trouble.off !== false) found.push({ state: "off", detail: `History is off: ${trouble.what}. Your pages open and save as always, but no version of them is kept. Click to put it right.` });
  const look = health ? toLookAt(health) : [];
  if (look.length > 0) found.push({ state: "look", detail: `${look.join(" ")} Click to see it in Vault health.` });
  if (health && health.conflicts.length > 0) {
    found.push({ state: "external", detail: `${many(health.conflicts.length, "page has", "pages have")} a second version. Compare them and keep one.` });
  }
  if (health && health.proposals > 0) found.push({ state: "proposed", detail: `${many(health.proposals, "change is", "changes are")} waiting for your review.` });
  if (states.some((s) => s === "edited" || s === "saving")) found.push({ state: "saving", detail: "Your latest edits are being written." });
  if (health && health.index.unindexed > 0) found.push({ state: "indexing", detail: `${many(health.index.unindexed, "file is", "files are")} not in the search index yet.` });
  const old = staleDetail(health, sync);
  if (old) found.push({ state: "stale", detail: old });
  return found;
}

/** What works around a problem that lasts: a sentence for each, for as long as it does. */
function toLookAt({ settings, unread = [], backup }: ActivityFacts): string[] {
  // A folder somebody linked in or keeps as a repository of its own is out by choice.
  const left = (backup.leftOut ?? []).filter((file) => !file.chosen).length;
  return [
    settings ? `${settings}.` : "",
    unread.length > 0 ? `${many(unread.length, "folder", "folders")} could not be read, so nothing in ${unread.length === 1 ? "it" : "them"} shows here.` : "",
    left > 0 ? `${many(left, "file is", "files are")} not in the history or the backup.` : "",
  ].filter(Boolean);
}

/** How the sync stands (backup/sync-state.ts). One under way does not count: what went wrong before it is still so until it is through. */
const syncOf = (health: ActivityFacts): SyncState => syncStateOf({ history: true, remote: null, backup: { ...health.backup, syncing: false }, backupFile: health.backupFile }, null);

/** What is old or waits for the person, in a sentence; null when nothing does. */
function staleDetail(health: ActivityFacts | null, sync: SyncState | null): string | null {
  if (sync && (sync.state === "attention" || health?.backup.behind) && sync.tone === "stale") return sync.detail;
  return health?.backupFile?.state === "stale" ? "The newest backup file is over a day old." : null;
}

/** The state to show, with a sentence about it and the others behind it. */
export function activityOf(input: ActivityInput): Activity {
  const found = conditionsOf(input);
  const [first, ...also] = found;
  if (!first) return { state: "saved", label: ACTIVITY_LABELS.saved, detail: "All changes are saved.", also: [], target: null };
  return { state: first.state, label: ACTIVITY_LABELS[first.state], detail: first.detail, also, target: TARGETS[first.state] };
}
