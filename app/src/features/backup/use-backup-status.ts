// The backup's richer status (waiting changes, verified, files left out,
// visibility, lost history) from the desktop app, kept beside the vault status
// the window already reads. The browser preview has none.

import { invoke } from "@tauri-apps/api/core";
import { useEffect } from "react";
import { create } from "zustand";

import type { BackupStatus } from "../../lib/vault/backup-types";
import { useVaultStatus } from "../workspace/status";
import { canBackUp } from "./api";

interface State {
  status: BackupStatus | null;
  refresh(): Promise<void>;
}

export const useBackupStatus = create<State>()((set) => ({
  status: null,
  async refresh() {
    if (!canBackUp()) return;
    try {
      set({ status: await invoke<BackupStatus>("backup_status") });
    } catch {
      // Keep the last answer; the next refresh tries again.
    }
  },
}));

/** Reads it again whenever the vault's own status moves (a commit, a push), for as long as the window is open. */
export function useBackupWatch(): void {
  // What it goes by and no more: the status is read every minute, and the window that calls this would be drawn again each time.
  const lastPush = useVaultStatus((s) => s.status?.backup.lastPush);
  const state = useVaultStatus((s) => s.status?.backup.state);
  const pending = useVaultStatus((s) => s.status?.pending);
  useEffect(() => {
    void useBackupStatus.getState().refresh();
  }, [lastPush, state, pending]);
}
