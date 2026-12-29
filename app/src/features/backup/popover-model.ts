// What the status popover says beside the sync state (sync-state.ts): what was
// left out, what there is to choose, and where the backup is. Pure, so every
// state can be tested.

import { relativeTime } from "../../lib/dates";
import type { BackupStatus } from "../../lib/vault/backup-types";
import type { VaultStatus } from "../../lib/vault/types";
import { changes, pausedAsPublic } from "./sync-state";

export { pausedAsPublic } from "./sync-state";

export interface Skipped {
  path: string;
  text: string;
  /** What can be done about it. */
  advice: string;
}

export interface PopoverView {
  /** No backup is set up: the popover offers setup only. */
  off: boolean;
  /** "3 changes waiting", when some are. */
  waiting: string | null;
  /** "Verified 2 days ago", or null when it never was. */
  verified: string | null;
  /** Files left out, one line each, with the file to act on. */
  skipped: Skipped[];
  /** The repository is public and nobody said they want that. */
  publicRepo: boolean;
  /** The backup on GitHub lost history that this computer has. */
  lostHistory: boolean;
  /** Where the backup lives, for "Open on GitHub". */
  remote: string | null;
}

const mb = (bytes: number) => `${Math.max(1, Math.round(bytes / (1024 * 1024)))} MB`;

export function popoverView(vault: VaultStatus | null, backup: BackupStatus | null, now = Date.now()): PopoverView {
  const skipped: Skipped[] = [
    ...(backup?.skipped ?? []).map((f) => ({ path: f.path, text: `Not backed up: ${f.path} is ${mb(f.size)}, over GitHub's 100 MB limit`, advice: "Move it out of the vault, or shrink it." })),
    ...(vault?.backup.leftOut ?? []).map((f) => ({ path: f.path, text: `Not backed up: ${f.path}, because ${f.why}`, advice: "It is tried again every ten minutes." })),
  ];
  return {
    off: !vault || vault.backup.state === "off",
    waiting: backup && backup.unpushed > 0 ? `${changes(backup.unpushed)} waiting` : null,
    verified: backup?.verifiedAt ? `Verified ${relativeTime(Date.parse(backup.verifiedAt), now)}` : null,
    skipped,
    publicRepo: pausedAsPublic(backup),
    lostHistory: backup?.lostHistory ?? false,
    remote: vault?.remote ?? backup?.repoUrl ?? null,
  };
}
