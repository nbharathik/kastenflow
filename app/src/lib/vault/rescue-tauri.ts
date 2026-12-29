// Putting a vault right through Tauri commands (app/src-tauri/src/commands/rescue.rs).

import { invoke } from "@tauri-apps/api/core";

import type { RescueOps, VaultMoved } from "./rescue-types";

export const tauriRescue: RescueOps = {
  startHistoryAgain: () => invoke<string | null>("history_start_again"),
  historyFromBackup: (file) => invoke<string | null>("history_from_backup", { file }),
  trustGitFolder: (mark) => invoke<void>("history_trust_git", { mark }),
  cleanGitFolder: (mark) => invoke<void>("history_clean_git", { mark }),
  writeSettingsAgain: () => invoke<void>("write_settings_again"),
  keepCopy: (copy, original) => invoke<string | null>("keep_copy", { copy, original }),
  vaultMoved: () => invoke<VaultMoved | null>("vault_moved"),
  answerVaultMoved: (goOn) => invoke<void>("answer_vault_moved", { goOn }),
};
