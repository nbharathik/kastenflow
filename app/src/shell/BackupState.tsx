// The sync beside the vault's name: while it runs, while something is wrong
// with it, and while there is none, as nobody else says so once Home's card was put away.
// All well is not said here, nor being offline, which passes by itself: the menu of the name has that and the rest.

import { inDemo } from "../demo/flag";
import { canBackUp } from "../features/backup/api";
import type { SyncState } from "../features/backup/sync-state";
import { useSyncState } from "../features/backup/use-sync-state";
import { useVaultStatus } from "../features/workspace/status";
import { useWorkspace } from "../features/workspace/store";
import { useNoStatusBar } from "./StatusAway";

/** How the sync stands, for a menu; null before it is known, and in the browser preview, where there is none to make. */
export function useBackupSaid(): SyncState | null {
  const error = useVaultStatus((s) => s.error);
  const sync = useSyncState();
  const vaultOpen = useWorkspace((s) => s.client?.kind === "vault" || (s.client !== null && inDemo()));
  if (!vaultOpen || !canBackUp()) return null;
  if (error) return { state: "attention", tone: "failing", label: "Problem saving history", detail: error, action: null };
  return sync;
}

/** The states worth a word beside the name. */
const SPOKEN: readonly SyncState["state"][] = ["off", "syncing", "attention"];

/** The words, for inside a button or a row. With the status bar on, the bar has them. */
export function BackupState() {
  const none = useNoStatusBar();
  const said = useBackupSaid();
  if (!none || !said || !SPOKEN.includes(said.state)) return null;
  return (
    <span className="side-backup" data-tone={said.tone} title={said.detail}>
      {said.label}
    </span>
  );
}
