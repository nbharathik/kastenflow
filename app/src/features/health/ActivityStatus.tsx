// The status area's one indicator: Saved, Saving, Indexing, External changes,
// Needs a look, Proposed, Stale or Failed (activity.ts says which). Beside "Saved" it keeps
// saying how fresh the backup is, as the backup dot did. A click goes to what
// needs a look: Review for proposals, otherwise the health page in Settings.

import { useEffect, useMemo, useRef } from "react";

import { say } from "../../lib/say";
import { useShell } from "../../lib/store";
import { useInterval } from "../../lib/use-interval";
import { describeBackup, useVaultStatus } from "../workspace/status";
import { useStamp } from "../workspace/revision";
import { useWorkspace } from "../workspace/store";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { activityOf, type Activity, type ActivityState } from "./activity";
import { useHealth } from "./health-store";

/** The light look is taken again this long after the last change to the vault, and on this beat. */
const SETTLE_MS = 400;
const POLL_MS = 30_000;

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

/** Saving is said only when it does not work, and once more when it does again: never each "Saving…" on the way. */
function useSaidWhenNotSaved({ state, detail }: Activity): void {
  const failed = state === "failed";
  const was = useRef(false);
  useEffect(() => {
    if (failed) say(detail, { now: true, about: "saving" });
    else if (was.current) say("Working again: your changes are being saved.", { about: "saving" });
    was.current = failed;
  }, [failed, detail]);
}

export function ActivityStatus() {
  const client = useWorkspace((s) => s.client);
  const saves = useShell((s) => s.saveStates);
  const commitError = useVaultStatus((s) => s.error);
  const status = useVaultStatus((s) => s.status);
  const health = useHealth((s) => s.activity);
  const stamp = useStamp("notes", "boards", "decks");

  // Read after a change to the vault has settled, after a commit, and on a slow beat for what happens outside (proposals, copies). Only the light look: the whole report is read where it is shown.
  useEffect(() => {
    if (!client) return;
    const timer = setTimeout(() => void useHealth.getState().refreshActivity(), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [client, stamp, status, commitError]);
  useInterval(() => void useHealth.getState().refreshActivity(), POLL_MS, Boolean(client));

  const activity = useMemo(() => activityOf({ saves, commitError, health }), [saves, commitError, health]);
  useSaidWhenNotSaved(activity);
  if (!client) return null;
  // Beside "Saved", how fresh the backup is (a vault on this computer; the preview keeps none).
  const backup = activity.state === "saved" && status && client.kind === "vault" ? describeBackup(status) : null;
  const count = activity.state === "external" ? health?.conflicts.length : activity.state === "proposed" ? health?.proposals : undefined;
  const lines = [activity.detail, ...activity.also.map((c) => c.detail)];
  const full = backup ? `${activity.label}. ${backup.label}. ${backup.detail}`.trim() : `${activity.label}. ${lines.join(" ")}`;
  const open = () => {
    if (activity.target === "review") useWorkspace.getState().go({ view: "review" });
    else openSettingsAt({ group: "history", row: "history.health" });
  };
  return (
      <button
        type="button"
        onClick={open}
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
