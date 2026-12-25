// How things stand in the open vault, for whoever shows it: the status bar,
// or, without one, a pane's row. Watched once, by the window.

import { useEffect, useMemo, useRef } from "react";

import { say } from "../../lib/say";
import { useShell } from "../../lib/store";
import { useInterval } from "../../lib/use-interval";
import { useStamp } from "../workspace/revision";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { activityOf, type Activity } from "./activity";
import { useHealth } from "./health-store";

/** The light look is taken again this long after the last change to the vault, and on this beat. */
const SETTLE_MS = 400;
const POLL_MS = 30_000;

export function useActivity(): Activity {
  const saves = useShell((s) => s.saveStates);
  const commitError = useVaultStatus((s) => s.error);
  const health = useHealth((s) => s.activity);
  return useMemo(() => activityOf({ saves, commitError, health }), [saves, commitError, health]);
}

/** Where a press on the state goes: Review for proposals, otherwise the health page in Settings. */
export function openActivity({ target }: Activity): void {
  if (target === "review") useWorkspace.getState().go({ view: "review" });
  else openSettingsAt({ group: "history", row: "history.health" });
}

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

/** Keeps the state fresh for as long as the window is open, whether or not it is shown. */
export function useActivityWatch(): void {
  const client = useWorkspace((s) => s.client);
  const commitError = useVaultStatus((s) => s.error);
  const pending = useVaultStatus((s) => s.status?.pending);
  const stamp = useStamp("notes", "boards", "decks");
  // Read after a change to the vault has settled, after a commit, and on a slow beat for what happens outside (proposals, copies). Only the light look: the whole report is read where it is shown.
  useEffect(() => {
    if (!client) return;
    const timer = setTimeout(() => void useHealth.getState().refreshActivity(), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [client, stamp, pending, commitError]);
  useInterval(() => void useHealth.getState().refreshActivity(), POLL_MS, Boolean(client));
  useSaidWhenNotSaved(useActivity());
}
