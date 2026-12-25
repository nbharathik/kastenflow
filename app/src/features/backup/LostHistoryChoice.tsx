// A repository on GitHub that lost history this computer still has. Nothing is
// sent until the person chooses, in the status bar's panel or in Settings.

import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";

import type { CarryOn } from "../../lib/vault/backup-types";
import { Button } from "../../ui/Button";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { message } from "./parts";
import { LOST_WHY } from "./sync-state";
import { useBackupStatus } from "./use-backup-status";

export function LostHistoryChoice({ disabled = false }: { disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const choose = async (job: () => Promise<string>) => {
    const { toast } = useWorkspace.getState();
    setBusy(true);
    try {
      toast(await job());
    } catch (err) {
      toast(message(err), "failed");
    } finally {
      setBusy(false);
      void useVaultStatus.getState().refresh();
      void useBackupStatus.getState().refresh();
    }
  };
  const saveAll = async () => `Saved this computer's full history to ${await invoke<string>("backup_save_full_history")} on GitHub`;
  const carryOn = async () => {
    const found = await invoke<CarryOn>("backup_carry_on");
    return found.canPush ? "Carrying on with the backup as it is now" : "This computer’s history and the backup share nothing, so nothing was sent";
  };
  return (
    <div role="alert" className="text-13 text-warning">
      <p>{LOST_WHY}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <Button size="sm" disabled={disabled || busy} onClick={() => void choose(saveAll)}>
          Save this computer’s full history as a separate copy on GitHub
        </Button>
        <Button size="sm" tone="quiet" disabled={disabled || busy} onClick={() => void choose(carryOn)}>
          Carry on with the backup as it is now
        </Button>
      </div>
    </div>
  );
}
