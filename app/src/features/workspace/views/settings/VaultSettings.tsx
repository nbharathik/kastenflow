// Settings → Vault: where the notes live, bringing notes in, and switching to
// another folder; and the row the backup and history parts draw with.

import { Button } from "../../../../ui/Button";
import type { RowComponent } from "../../../backup/parts";
import { askToExport } from "../../../projects/export/request";
import { showInFolder } from "../../page/page-file";
import { askToSwitchVault } from "../../../vaults/switch";
import { useWorkspace } from "../../store";
import { copiedConfig } from "./copied-config";
import { closeSettings, goFromSettings } from "./jump";
import { Group, Row } from "./parts";

export function VaultSettings() {
  const client = useWorkspace((s) => s.client);
  const preview = client?.kind === "preview";

  return (
    <Group title="Vault">
      <Row id="vault.location" help={preview ? "Edits are kept in this browser only. Run the desktop app to work on a folder." : undefined} detail={preview ? "Kept in this browser" : undefined}>
        <code className="kasten-set-path" title={client?.label}>
          {client?.label ?? "No vault"}
        </code>
        {!preview && (
          <Button size="sm" icon="folder-open" onClick={() => void showInFolder()}>
            Show in folder
          </Button>
        )}
      </Row>
      <Row id="vault.import">
        <Button size="sm" icon="import" onClick={() => goFromSettings({ view: "import" })}>
          Import…
        </Button>
      </Row>
      {!preview && (
        <Row id="vault.export">
          <Button size="sm" icon="upload" onClick={() => {
              closeSettings();
              askToExport();
            }}>
            Export…
          </Button>
        </Row>
      )}
      {!preview && (
        <Row id="vault.switch">
          <Button size="sm" icon="move-to" onClick={askToSwitchVault}>
            Switch…
          </Button>
        </Row>
      )}
    </Group>
  );
}

/** The vault's own settings as text, for Advanced. */
export function CopySettingsRow() {
  const client = useWorkspace((s) => s.client);
  if (!client || client.kind === "preview") return null;
  const copy = async () => {
    const { toast } = useWorkspace.getState();
    try {
      const config = await client.getConfig();
      await navigator.clipboard.writeText(copiedConfig(config));
      toast("Copied the vault's settings");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "failed");
    }
  };
  return (
    <Row id="vault.copy">
      <Button size="sm" icon="copy" onClick={() => void copy()}>
        Copy
      </Button>
    </Row>
  );
}

/** The backup rows' ids in the index, from the names they draw themselves with. */
const SAFETY_ID: Record<string, string> = {
  "Vault folder": "history.synced",
  History: "history.history",
  "Back up to GitHub": "backup.github",
  GitHub: "backup.github",
  "Back up to another git host": "backup.remote",
  "Get latest": "backup.latest",
  "Backup files": "backup.files",
  "Check the vault": "history.check",
};

/** The row the backup parts draw with: Settings' own, given the index id of what they are about. */
export const SAFETY_ROW: RowComponent = ({ label, detail, help, stacked, children }) => {
  const id = SAFETY_ID[label] ?? (label.startsWith("Token for") ? "backup.token" : "backup.status");
  // What the backup is doing now stays in view; the rest of what it says is behind the ?.
  const status = id === "backup.status" || id === "history.synced";
  return (
    <Row id={id} label={label} help={help} stacked={stacked} detail={status && typeof detail === "string" ? <>{detail}</> : detail}>
      {children}
    </Row>
  );
};
