// How the backup stands in one quiet line, at the top of History: saved,
// waiting or failed. Its button opens the same panel as the status bar's.

import { useState } from "react";

import { useInterval } from "../../lib/use-interval";
import { Button } from "../../ui/Button";
import { useVaultStatus } from "../workspace/status";
import { canBackUp } from "./api";
import { popoverView, saidOf } from "./popover-model";
import { showBackup } from "./popover-state";
import { DOT } from "./StatusButton";
import { useBackupStatus } from "./use-backup-status";

/** Nothing while there is no backup: `HistoryOnlyHere` says that, and offers one. */
export function BackupLine() {
  const vault = useVaultStatus((s) => s.status);
  const backup = useBackupStatus((s) => s.status);
  const [, setNow] = useState(0);
  // "2 min ago" goes on while the view stays open.
  useInterval(() => setNow((n) => n + 1), 60_000);
  if (!canBackUp() || !vault || vault.backup.state === "off") return null;
  const said = saidOf(vault, backup);
  const view = popoverView(vault, backup);
  const words = [said.label, view.waiting, view.failing ?? (view.behind ? "another computer backed up changes this one does not have" : null)].filter(Boolean).join(" · ");
  return (
    <p className="mt-3 flex flex-wrap items-center gap-2 text-13 text-muted">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOT[said.tone]}`} />
      <span className="min-w-0">{words}</span>
      <Button size="sm" tone="quiet" onClick={showBackup}>
        Backup
      </Button>
    </p>
  );
}
