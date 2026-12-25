// Whether the backup status popover is open, so the palette and a notice can
// open it as well as the status bar's button.

import { create } from "zustand";


export const useBackupPopover = create<{ open: boolean }>()(() => ({ open: false }));

/** Shows how the backup stands and what there is to choose: at the status bar, or at the window's foot when there is none (shell/StatusAway.tsx). */
export const showBackup = (): void => useBackupPopover.setState({ open: true });
