// What changed while the app was closed, file by file, and taking it back as
// one step.

import { useId, useState } from "react";

import type { WhileAway } from "../../lib/vault/health-types";
import { Button } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { Words } from "../../ui/Words";
import { CommitFiles } from "../review/CommitRow";
import { useWorkspace } from "../workspace/store";
import { undoCommitted } from "../workspace/undo";
import { count } from "../review/words";

export function AwayChanges({ away, onClose }: { away: WhileAway; onClose(): void }) {
  const title = useId();
  const [busy, setBusy] = useState(false);
  const { toast } = useWorkspace.getState();
  const undo = async () => {
    setBusy(true);
    try {
      if (await undoCommitted(away.commit, { said: "Took back what changed outside the app" })?.run((words) => toast(words))) return onClose();
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "failed");
    }
    setBusy(false);
  };
  return (
    <Modal labelledBy={title} onClose={onClose} className="ui-dialog w-[min(100%,760px)]">
      <h2 id={title} className="ui-dialog-title">
        {count(away.files, "file")} changed outside the app
      </h2>
      <div className="ui-dialog-body">
        <p>These changes were made while KastenFlow was closed, by another app or by sync. They are one entry in the history.</p>
        <CommitFiles id={away.commit} className="space-y-2" />
      </div>
      <footer className="ui-dialog-foot">
        <Button disabled={busy} onClick={() => void undo()}>
          <Words room="Undo these changes">{busy ? "Undoing…" : "Undo these changes"}</Words>
        </Button>
        <Button tone="primary" autoFocus onClick={onClose}>
          Keep them
        </Button>
      </footer>
    </Modal>
  );
}
