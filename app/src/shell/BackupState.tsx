// The backup beside the vault's name at the foot of the sidebar, only while
// something is wrong with it: a sidebar where all is well says nothing.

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

const INK = { stale: "text-warning", failing: "text-danger", ok: "", off: "" } as const;

/** The words, for inside a button or a row. With the status bar on, the bar has them. */
export function BackupState() {
  const said = useBackupSaid();
  if (!said || said.tone === "ok" || said.tone === "off") return null;
  return (
    <span className={`side-backup block truncate text-12 ${INK[said.tone]}`} data-tone={said.tone} title={said.detail}>
      {said.label}
    </span>
  );
}
