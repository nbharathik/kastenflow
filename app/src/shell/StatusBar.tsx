import { BackupStatusButton } from "../features/backup/StatusButton";
import type { Tone } from "../features/backup/sync-state";
import { ActivityStatus } from "../features/health/ActivityStatus";
import { ImportStatus } from "../features/import/ImportStatus";
import { NoticesButton } from "../features/workspace/overlays/NoticeList";
import { useWorkspace } from "../features/workspace/store";
import { openable } from "../features/workspace/tree";
import { UpdatePill } from "../features/updates/UpdatePill";

export const DOT: Record<Tone, string> = {
  off: "bg-muted/50",
  ok: "bg-success",
  stale: "bg-warning",
  failing: "bg-danger",
};

/** How many notes there are, one indicator for how things
 * stand (saved, saving, indexing, outside changes, proposals, stale or
 * failed, with the backup beside "Saved"), an import that goes on while
 * another view is open, and a newer Kasten when one is
 * out: quiet, in the faint text, until something needs a look. The versions
 * are in Settings → About, the vault's folder in Settings → Vault. A setting:
 * without it StatusAway.tsx says what has to be said. */
export function StatusBar() {
  const client = useWorkspace((s) => s.client);
  const count = useWorkspace((s) => openable(s.notes).length);

  return (
    <footer role="contentinfo" className="flex h-6 shrink-0 items-center gap-3 border-t border-line bg-panel px-3 text-12 text-faint">
      {client?.kind === "preview" && (
        <span aria-label="Vault" className="truncate">
          {`Browser preview: sample notes, ${client.kept === "memory" ? "kept until you reload" : "saved in this browser"}`}
        </span>
      )}
      <span aria-hidden="true" className="ml-auto" />
      {client && <span className="shrink-0">{count} {count === 1 ? "note" : "notes"}</span>}
      <ImportStatus />
      <ActivityStatus />
      <BackupStatusButton />
      <UpdatePill />
      <NoticesButton />
    </footer>
  );
}
