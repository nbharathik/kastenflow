// The backup beside the vault's name, only while something is wrong with it:
// a sidebar where all is well says nothing. What it says is in words; the
// menu of the name has the rest.

import { saidOf } from "../features/backup/popover-model";
import { useBackupStatus } from "../features/backup/use-backup-status";
import { useVaultStatus, type Said } from "../features/workspace/status";

/** How the backup stands, for a menu; null before it is known. */
export function useBackupSaid(): Said | null {
  const vault = useVaultStatus((s) => s.status);
  const error = useVaultStatus((s) => s.error);
  const backup = useBackupStatus((s) => s.status);
  if (error) return { tone: "failing", label: "Problem saving history", detail: error };
  return vault ? saidOf(vault, backup) : null;
}

export function BackupState() {
  const said = useBackupSaid();
  if (!said || said.tone === "ok" || said.tone === "off") return null;
  return (
    <span className="side-backup" data-tone={said.tone} title={said.detail}>
      {said.label}
    </span>
  );
}
