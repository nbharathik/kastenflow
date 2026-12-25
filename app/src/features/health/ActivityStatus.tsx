// The status area's one indicator: Saved, Saving, Indexing, External changes,
// Needs a look, Proposed, Stale or Failed (activity.ts says which). Beside
// "Saved" it keeps saying how the sync stands. A click goes to what
// needs a look: Review for proposals, otherwise the health page in Settings.

import { useSyncState } from "../backup/use-sync-state";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import type { ActivityState } from "./activity";
import { openActivity, useActivity } from "./activity-now";
import { useHealth } from "./health-store";

const DOT: Record<ActivityState, string> = {
  saved: "bg-success",
  saving: "animate-pulse bg-warning",
  indexing: "animate-pulse bg-warning",
  look: "bg-warning",
  external: "bg-warning",
  proposed: "bg-warning",
  stale: "bg-warning",
  off: "bg-warning",
  failed: "bg-danger",
};

export function ActivityStatus() {
  const client = useWorkspace((s) => s.client);
  const status = useVaultStatus((s) => s.status);
  const health = useHealth((s) => s.activity);
  const activity = useActivity();
  const sync = useSyncState();
  if (!client) return null;
  // Beside "Saved", how the sync stands (a vault on this computer; the preview keeps none).
  const backup = activity.state === "saved" && status && client.kind === "vault" ? sync : null;
  const count = activity.state === "external" ? health?.conflicts.length : activity.state === "proposed" ? health?.proposals : undefined;
  const lines = [activity.detail, ...activity.also.map((c) => c.detail)];
  const full = backup ? `${activity.label}. ${backup.label}. ${backup.detail}`.trim() : `${activity.label}. ${lines.join(" ")}`;
  return (
      <button
        type="button"
        onClick={() => openActivity(activity)}
        title={backup ? `${activity.detail}\n${backup.label}${backup.detail ? `: ${backup.detail}` : ""}` : lines.join("\n")}
        aria-label={full}
        data-activity={activity.state}
        className={`flex shrink-0 items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-hover hover:text-ink ${activity.state === "saved" ? "" : "text-muted"}`}
      >
        <span aria-hidden="true" className={`size-2 rounded-full ${DOT[activity.state]}`} />
        <span>{activity.label}</span>
        {count ? <span>· {count}</span> : null}
        {activity.also.length > 0 && <span aria-hidden="true">+{activity.also.length}</span>}
        {status && status.pending > 0 && <span>· {status.pending} edited</span>}
      </button>
  );
}
