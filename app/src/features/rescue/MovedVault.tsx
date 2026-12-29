// The vault's folder was moved or renamed, and its backup was set for the old
// place: whether it goes on. Closed without a word it is asked again at the
// next start; an answer settles it.

import { useId, useState } from "react";

import type { VaultMoved } from "../../lib/vault/rescue-types";
import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { useHealth } from "../health/health-store";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";

export function MovedVault({ moved, onClose }: { moved: VaultMoved; onClose(): void }) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const answer = async (goOn: boolean) => {
    const { client, toast } = useWorkspace.getState();
    if (!client) return;
    setBusy(true);
    try {
      await client.answerVaultMoved(goOn);
      toast(goOn ? "The backup goes on as before" : "The backup is off for this vault. You can set it up again in Settings");
      void useVaultStatus.getState().refresh();
      void useHealth.getState().refreshActivity();
      onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "failed");
      setBusy(false);
    }
  };
  return (
    <Modal labelledBy={`${id}-title`} describedBy={`${id}-body`} onClose={onClose} className="ui-dialog w-[min(100%,480px)]">
      <h2 id={`${id}-title`} className="ui-dialog-title">
        Go on with this vault’s backup?
      </h2>
      <div id={`${id}-body`} className="ui-dialog-body">
        <p>This vault’s folder was moved or renamed. Before, it was here:</p>
        <p className="break-all font-mono text-12 text-ink">{moved.from}</p>
        {moved.folder && (
          <p>
            Its backup files went to <span className="break-all font-mono text-12 text-ink">{moved.folder}</span>.
          </p>
        )}
        {moved.remote && (
          <p>
            It was backed up to <span className="break-all font-mono text-12 text-ink">{moved.remote}</span>.
          </p>
        )}
      </div>
      <footer className="ui-dialog-foot">
        <Button disabled={busy} onClick={() => void answer(false)}>
          No, leave it off
        </Button>
        {/* Neither answer is only a way out, so neither has the focus: Escape leaves the question for later. */}
        <Button tone="primary" disabled={busy} onClick={() => void answer(true)}>
          Go on as before
        </Button>
      </footer>
    </Modal>
  );
}
