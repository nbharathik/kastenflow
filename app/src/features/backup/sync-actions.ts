// Doing what a sync state asks for. Every way in (the panel, the card in
// Settings) comes through here, so the same button does the same everywhere.

import { openClash } from "../clashes/open";
import { writeEverything } from "../workspace/page/before-exit";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { runSync } from "./look";
import { tellDone, tellNotDone } from "./not-done";
import { openWizard } from "./open-wizard";
import { showBackup } from "./popover-state";
import type { SyncActionId } from "./sync-state";
import { useBackupStatus } from "./use-backup-status";

/** Says yes to the address in the vault's settings, for this computer, and sends the first time. */
async function confirmHere(): Promise<void> {
  const { client } = useWorkspace.getState();
  if (!client) return;
  try {
    const left = await writeEverything();
    const after = await client.pushNow();
    if (after.state === "failing") throw new Error(after.lastError ?? "The sync did not finish. Try again in a moment.");
    tellDone("Synced", left);
  } catch (err) {
    tellNotDone(err, () => void confirmHere());
  } finally {
    void useVaultStatus.getState().refresh();
    void useBackupStatus.getState().refresh();
  }
}

export async function runSyncAction(id: SyncActionId): Promise<void> {
  switch (id) {
    case "history":
      return openSettingsAt({ group: "history", row: "history.history" });
    case "setUp":
      return void (await openWizard("github"));
    case "publicRepo":
    case "lostHistory":
      return showBackup();
    case "confirm":
      return confirmHere();
    case "signIn":
      return openSettingsAt({ group: "backup", row: "backup.setup" });
    case "clashes":
      return openClash();
    case "folder":
      return openSettingsAt({ group: "backup", row: "backup.files" });
    case "sync":
      return runSync();
  }
}
