// The one sync state (sync-state.ts) from what the window knows now.

import { useState } from "react";

import { useInterval } from "../../lib/use-interval";
import { useClashes } from "../clashes/store";
import { useVaultStatus } from "../workspace/status";
import { fromOtherComputer } from "./copies";
import { syncStateOf, type SyncState } from "./sync-state";
import { useBackupStatus } from "./use-backup-status";

/** How many pages wait for a choice between two computers' versions. */
export function useClashCount(): number {
  return useClashes((s) => (s.list ?? []).filter((item) => fromOtherComputer(item.copy)).length);
}

/** How the sync stands; null before the vault's status is known. Said again each minute, as "2 minutes ago" grows old. */
export function useSyncState(): SyncState | null {
  const vault = useVaultStatus((s) => s.status);
  const backup = useBackupStatus((s) => s.status);
  const clashes = useClashCount();
  const [, setTick] = useState(0);
  useInterval(() => setTick((n) => n + 1), 60_000);
  return vault ? syncStateOf(vault, backup, clashes) : null;
}
