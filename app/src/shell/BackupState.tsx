// The backup beside the vault's name: while something is wrong with it, and
// while there is none, as nobody else says so once Home's card was put away.
// All well is not said here: the menu of the name has that and the rest.

import { inDemo } from "../demo/flag";
import { canBackUp } from "../features/backup/api";
import { saidOf } from "../features/backup/popover-model";
import { useBackupStatus } from "../features/backup/use-backup-status";
import { useVaultStatus, type Said } from "../features/workspace/status";
import { useWorkspace } from "../features/workspace/store";
import { useNoStatusBar } from "./StatusAway";

/** How the backup stands, for a menu; null before it is known, and in the browser preview, where there is none to make. */
export function useBackupSaid(): Said | null {
  const vault = useVaultStatus((s) => s.status);
  const error = useVaultStatus((s) => s.error);
  const backup = useBackupStatus((s) => s.status);
  const vaultOpen = useWorkspace((s) => s.client?.kind === "vault" || (s.client !== null && inDemo()));
  if (!vaultOpen || !canBackUp()) return null;
  if (error) return { tone: "failing", label: "Problem saving history", detail: error };
  return vault ? saidOf(vault, backup) : null;
}

/** The words, for inside a button or a row. With the status bar on, the bar has them. */
export function BackupState() {
  const none = useNoStatusBar();
  const said = useBackupSaid();
  if (!none || !said || said.tone === "ok") return null;
  return (
    <span className="side-backup" data-tone={said.tone} title={said.detail}>
      {said.label}
    </span>
  );
}
