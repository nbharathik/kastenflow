// Whether the history can be asked for a page as it was: for messages that
// would send somebody there.

import { useVaultStatus } from "../workspace/status";
import { useHealth } from "./health-store";

/** Whether the history has the page at `path` as it was before this change: it is on, takes entries, and leaves the page out for no reason. */
export function historyHas(path: string): boolean {
  const { status } = useVaultStatus.getState();
  const { activity } = useHealth.getState();
  if (!status?.history || (activity?.historyTrouble && activity.historyTrouble.off !== false)) return false;
  return !(activity?.backup.leftOut ?? []).some((file) => file.path === path);
}
