// Whether the backup status popover is open, so the palette and a notice can
// open it as well as the status bar's button.

import { create } from "zustand";

import { useShell } from "../../lib/store";
import { openSettingsAt } from "../workspace/views/settings/jump";

export const useBackupPopover = create<{ open: boolean }>()(() => ({ open: false }));

/** Shows how the backup stands and what there is to choose. Focus mode has no status bar: there it is the same part of Settings. */
export function showBackup(): void {
  if (useShell.getState().focusMode) openSettingsAt({ group: "backup" });
  else useBackupPopover.setState({ open: true });
}
