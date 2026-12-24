// A backup repository that is public while nobody said they want that. Nothing
// is backed up until the person chooses, in the status bar's panel or in
// Settings.

import { invoke } from "@tauri-apps/api/core";
import { useState } from "react";

import { Button } from "../../ui/Button";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { githubPage } from "./back-up-now";
import { message } from "./parts";
import { useBackupStatus } from "./use-backup-status";

/** `owner/name` of a GitHub backup, for the commands that act on the repository. */
const repoOf = (remote: string | null) => githubPage(remote)?.replace("https://github.com/", "") ?? null;

export function PublicChoice({ remote, disabled = false }: { remote: string | null; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const repo = repoOf(remote);
  if (!repo) return null;
  const choose = async (command: "github_make_private" | "github_allow_public", said: string) => {
    const { toast } = useWorkspace.getState();
    setBusy(true);
    try {
      await invoke(command, { repo });
      toast(said);
    } catch (err) {
      toast(message(err), "failed");
    } finally {
      setBusy(false);
      void useVaultStatus.getState().refresh();
      void useBackupStatus.getState().refresh();
    }
  };
  return (
    <div role="alert" className="text-13 text-danger">
      <p>This backup is public, so anyone can read your notes. Nothing is backed up until you choose.</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <Button size="sm" disabled={disabled || busy} onClick={() => void choose("github_make_private", "The backup is private now")}>
          Make it private
        </Button>
        <Button size="sm" tone="quiet" disabled={disabled || busy} onClick={() => void choose("github_allow_public", "Backing up to the public repository")}>
          I want a public backup
        </Button>
      </div>
    </div>
  );
}
