// The sync's status popover, from the status bar or the sidebar's foot: how the
// sync stands, what was left out, and the few things to do about it.

import { useState, type RefObject } from "react";

import { Button } from "../../ui/Button";
import { Words } from "../../ui/Words";
import { showInFolder } from "../workspace/page/page-file";
import { Popup } from "../pages/page/Popup";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { githubPage, openBackupOnGitHub } from "./back-up-now";
import { runSync } from "./look";
import { LostHistoryChoice } from "./LostHistoryChoice";
import { message } from "./parts";
import { popoverView, type PopoverView } from "./popover-model";
import { PublicChoice } from "./PublicChoice";
import { runSyncAction } from "./sync-actions";
import { useBackupStatus } from "./use-backup-status";
import { useSyncState } from "./use-sync-state";

function Problems({ view, busy }: { view: PopoverView; busy: boolean }) {
  return (
    <>
      {view.publicRepo && <PublicChoice remote={view.remote} disabled={busy} />}
      {view.lostHistory && <LostHistoryChoice disabled={busy} />}
      {view.skipped.map((f) => (
        <div key={f.path} className="text-13 text-warning">
          <p>{f.text}.</p>
          <div className="mt-1.5 flex gap-1.5">
            <Button size="sm" onClick={() => void showInFolder(f.path)}>
              Show it
            </Button>
            <span className="self-center text-12 text-muted">{f.advice}</span>
          </div>
        </div>
      ))}
    </>
  );
}

/** `side`: the edge it keeps to, the status bar's button being at the right and the sidebar's foot at the left. */
export function StatusPopover({ anchor, side = "right", onClose }: { anchor?: RefObject<HTMLElement | null>; side?: "left" | "right"; onClose: () => void }) {
  const vault = useVaultStatus((s) => s.status);
  const backup = useBackupStatus((s) => s.status);
  const sync = useSyncState();
  const [busy, setBusy] = useState<string | null>(null);
  const view = popoverView(vault, backup);
  const { toast } = useWorkspace.getState();

  const guard = async (what: string, job: () => Promise<unknown>) => {
    setBusy(what);
    try {
      await job();
    } catch (err) {
      toast(message(err), "failed");
    } finally {
      setBusy(null);
      void useVaultStatus.getState().refresh();
      void useBackupStatus.getState().refresh();
    }
  };
  // What there is to choose stands right here, with its own words and buttons.
  const choosing = view.publicRepo || view.lostHistory;
  const action = choosing ? null : (sync?.action ?? null);
  // Until this computer may use the address there is nothing else to press.
  const canSync = !view.off && !choosing && action?.id !== "confirm";
  const running = busy === "sync" || sync?.state === "syncing";

  return (
    <Popup label="Sync status" anchor={anchor} onClose={onClose} className={`kasten-backup-popover absolute bottom-full ${side === "left" ? "left-0" : "right-0"} mb-1 w-[340px] space-y-2 p-3 text-left text-13 text-ink`}>
      <div role="status" className="space-y-1">
        <p className="font-medium">{sync?.label ?? "Reading how the sync stands"}</p>
        {sync?.detail && !choosing && <p className="break-words text-muted">{sync.detail}</p>}
      </div>
      {!view.off && (
        <>
          {view.waiting && sync?.state === "attention" && <p>{view.waiting}</p>}
          {view.verified && <p className="text-muted">{view.verified}</p>}
          <Problems view={view} busy={busy !== null} />
        </>
      )}
      <div className="flex flex-wrap gap-1.5 pt-1">
        {action && action.id !== "sync" && (
          <Button
            tone="primary"
            size="sm"
            disabled={busy !== null}
            onClick={() => {
              // What needs this panel's room (a dialog, Settings) closes it.
              if (action.id !== "confirm") onClose();
              void guard("action", () => runSyncAction(action.id));
            }}
          >
            {action.label}
          </Button>
        )}
        {canSync && (
          <Button size="sm" tone={action && action.id !== "sync" ? "secondary" : "primary"} disabled={busy !== null || running} onClick={() => void guard("sync", runSync)}>
            <Words room="Syncing…">{running ? "Syncing…" : action?.id === "sync" ? action.label : "Sync now"}</Words>
          </Button>
        )}
        {githubPage(view.remote) && (
          <Button size="sm" onClick={() => openBackupOnGitHub(view.remote)}>
            Open on GitHub
          </Button>
        )}
        <Button
          size="sm"
          tone="quiet"
          onClick={() => {
            onClose();
            openSettingsAt({ group: "backup" });
          }}
        >
          Sync settings
        </Button>
      </div>
    </Popup>
  );
}
