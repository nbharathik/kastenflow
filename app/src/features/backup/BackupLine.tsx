// How the sync stands in one quiet line, at the top of History: up to date,
// waiting or in need of something. Its button opens the same panel as the
// status bar's.

import { Button } from "../../ui/Button";
import { canBackUp } from "./api";
import { showBackup } from "./popover-state";
import { DOT } from "./StatusButton";
import { useSyncState } from "./use-sync-state";

/** Nothing while there is no backup: `HistoryOnlyHere` says that, and offers one. */
export function BackupLine() {
  const sync = useSyncState();
  if (!canBackUp() || !sync || sync.state === "off") return null;
  const words = [sync.label, sync.state === "upToDate" ? null : sync.detail].filter(Boolean).join(" · ");
  return (
    <p className="mt-3 flex flex-wrap items-center gap-2 text-13 text-muted">
      <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${DOT[sync.tone]}`} />
      <span className="min-w-0">{words}</span>
      <Button size="sm" tone="quiet" onClick={showBackup}>
        Sync
      </Button>
    </p>
  );
}
