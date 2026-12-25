// The backup's status popover, from the status bar: how fresh the backup is,
// what waits, what was left out, and the few things to do about it.

import { invoke } from "@tauri-apps/api/core";
import { useState, type RefObject } from "react";

import type { CarryOn } from "../../lib/vault/backup-types";
import { Button } from "../../ui/Button";
import { Words } from "../../ui/Words";
import { showInFolder } from "../workspace/page/page-file";
import { Popup } from "../pages/page/Popup";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { githubPage, openBackupOnGitHub, runBackUpNow } from "./back-up-now";
import { runGetLatest } from "./latest";
import { message } from "./parts";
import { popoverView, type PopoverView } from "./popover-model";
import { PublicChoice } from "./PublicChoice";
import { openWizard } from "./open-wizard";
import { useBackupStatus } from "./use-backup-status";

function Problems({ view, busy, run }: { view: PopoverView; busy: boolean; run: (job: () => Promise<void>) => void }) {
  const { toast } = useWorkspace.getState();
  return (
    <>
      {view.publicRepo && <PublicChoice remote={view.remote} disabled={busy} />}
      {view.lostHistory && (
        <div role="alert" className="text-13 text-warning">
          <p>The backup on GitHub is missing some of your history. This computer still has all of it.</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            <Button
              size="sm"
              disabled={busy}
              onClick={() => run(async () => void toast(`Saved this computer's full history to ${await invoke<string>("backup_save_full_history")} on GitHub`))}
            >
              Save this computer’s full history as a separate copy on GitHub
            </Button>
            <Button
              size="sm"
              tone="quiet"
              disabled={busy}
              onClick={() =>
                run(async () => {
                  const found = await invoke<CarryOn>("backup_carry_on");
                  toast(found.canPush ? "Carrying on with the backup as it is now" : "This computer’s history and the backup share nothing, so nothing was sent");
                })
              }
            >
              Carry on with the backup as it is now
            </Button>
          </div>
        </div>
      )}
      {view.failing && (
        <p role="alert" className="text-13 text-danger">
          Backing up is not working: {view.failing}
        </p>
      )}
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
  const act = (job: () => Promise<void>) => void guard("fix", job);

  return (
    <Popup label="Backup status" anchor={anchor} onClose={onClose} className={`absolute bottom-full ${side === "left" ? "left-0" : "right-0"} mb-1 w-[340px] space-y-2 p-3 text-left text-13 text-ink`}>
      <p className="font-medium" role="status">
        {view.headline}
      </p>
      {view.off ? (
        <>
          <p className="text-muted">History is on this computer only. Back it up to keep your notes safe if this computer is lost.</p>
          <Button tone="primary" size="sm" onClick={() => void openWizard().then(onClose)}>
            Set up backup
          </Button>
        </>
      ) : (
        <>
          {view.waiting && <p>{view.waiting}</p>}
          {view.verified && <p className="text-muted">{view.verified}</p>}
          {view.behind && <p className="text-warning">Another computer backed up changes this one does not have.</p>}
          <Problems view={view} busy={busy !== null} run={act} />
          <div className="flex flex-wrap gap-1.5 pt-1">
            <Button size="sm" tone={view.publicRepo ? "secondary" : "primary"} disabled={busy !== null} onClick={() => void guard("now", runBackUpNow)}>
              <Words room="Backing up…">{busy === "now" ? "Backing up…" : "Back up now"}</Words>
            </Button>
            <Button size="sm" disabled={busy !== null} onClick={() => void guard("latest", () => runGetLatest())}>
              Get latest
            </Button>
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
              Backup settings
            </Button>
          </div>
        </>
      )}
    </Popup>
  );
}
