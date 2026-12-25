// Asking to switch to another vault, from the vault's menu or Settings. The
// dialog (SwitchVault.tsx) loads when it is asked for, and Settings gives way to it.

import { create } from "zustand";

import { closeSettings } from "../workspace/views/settings/jump";

export const useVaultSwitch = create<{ open: boolean }>(() => ({ open: false }));

export function askToSwitchVault(): void {
  closeSettings();
  useVaultSwitch.setState({ open: true });
}

export const closeVaultSwitch = (): void => useVaultSwitch.setState({ open: false });
