// Get latest by itself: the changes another computer sent come in beside this
// one's, from the repository or from a backup file, and nothing is sent. A
// sync does both; this is for who wants only the one, or has only a file.

import { useState } from "react";

import { FolderPicker } from "../vaults/FolderPicker";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { runGetLatest } from "./latest";
import { BUTTON, type RowComponent } from "./parts";
import { Words } from "../../ui/Words";

export function LatestRow({ Row }: { Row: RowComponent }) {
  const client = useWorkspace((s) => s.client);
  const status = useVaultStatus((s) => s.status);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  if (!client || !status?.history) return null;

  const confirmed = status.remote !== null && status.backup.state !== "unconfirmed";
  const latest = async (file?: string) => {
    setPicking(false);
    setBusy(true);
    await runGetLatest(file);
    setBusy(false);
  };

  return (
    <>
      {(confirmed || status.backupFolder) && (
        <Row
          label="Get latest"
          detail={
            status.unfinished
              ? "Getting the latest stopped part way. Get latest finishes it."
              : "Brings in what you changed on another computer. Nothing here is overwritten: a page changed on both keeps the other version beside yours."
          }
        >
          <div className="flex items-center gap-1.5">
            {confirmed && (
              <button type="button" className={BUTTON} disabled={busy} onClick={() => void latest()}>
                <Words room="Get latest">{busy ? "Getting…" : "Get latest"}</Words>
              </button>
            )}
            <button type="button" className={BUTTON} disabled={busy} onClick={() => setPicking(true)}>
              From a file…
            </button>
          </div>
        </Row>
      )}
      {picking && (
        <FolderPicker title="Get latest from a backup file" start={status.backupFolder ?? undefined} files="bundle" pickLabel="Use" onPick={(path) => void latest(path)} onClose={() => setPicking(false)} />
      )}
    </>
  );
}
