// How things stand in the open vault, for whoever shows it: the status bar,
// or, without one, a pane's row. Watched once, by the window.

import { useEffect, useMemo, useRef } from "react";

import { say } from "../../lib/say";
import { useShell } from "../../lib/store";
import { useInterval } from "../../lib/use-interval";
import type { VaultStatus } from "../../lib/vault/types";
import { useRevision } from "../workspace/revision";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { activityOf, type Activity } from "./activity";
import { useHealth } from "./health-store";

/** The light look is taken again this long after the last change to the vault. */
const SETTLE_MS = 400;
/** And on this beat, for what only the time of day changes (how old the last backup is). */
const POLL_MS = 5 * 60_000;

export function useActivity(): Activity {
  const saves = useShell((s) => s.saveStates);
  const commitError = useVaultStatus((s) => s.error);
  const health = useHealth((s) => s.activity);
  return useMemo(() => activityOf({ saves, commitError, health }), [saves, commitError, health]);
}

/** What the state says of the backups, to notice when it changes. */
const backupKey = (status: VaultStatus | null) => (status ? [status.backup.state, status.backup.lastPush, status.backupFile?.state, status.backupFile?.lastWritten].join(":") : "");

/** Where a press on the state goes: Review for proposals, otherwise the health page in Settings. */
export function openActivity({ target }: Activity): void {
  if (target === "review") useWorkspace.getState().go({ view: "review" });
  else openSettingsAt({ group: "history", row: "history.health" });
}

/** Saving is said only when it does not work, and once more when it does again: never each "Saving…" on the way. */
function useSaidWhenNotSaved(): void {
  const commitError = useVaultStatus((s) => s.error);
  const health = useHealth((s) => s.activity);
  // Only what is wrong, or nothing: the window draws again when that changes, and not at each step of every save.
  const wrong = useShell((s) => {
    const { state, detail } = activityOf({ saves: s.saveStates, commitError, health });
    return state === "failed" ? detail : null;
  });
  const failed = wrong !== null;
  const was = useRef(false);
  useEffect(() => {
    if (wrong !== null) say(wrong, { now: true, about: "saving" });
    else if (was.current) say("Working again: your changes are being saved.", { about: "saving" });
    was.current = failed;
  }, [failed, wrong]);
}

/** Keeps the state fresh for as long as the window is open, whether or not it is shown. What calls it is drawn again with each change to the vault: something that draws nothing (shell/Watchers.tsx). */
export function useActivityWatch(): void {
  const client = useWorkspace((s) => s.client);
  // Every change to the vault's files, a proposal of an agent's among them.
  const stamp = useRevision((s) => `${s.revision.epoch}:${s.revision.all}`);
  // Read after a change to the vault has settled, and after a commit, a push or a backup file. Only the light look: the whole report is read where it is shown.
  useEffect(() => {
    if (!client) return;
    let timer: ReturnType<typeof setTimeout>;
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void useHealth.getState().refreshActivity(), SETTLE_MS);
    };
    soon();
    // Listened to here and not drawn from: the status is read again and again, and the whole window would be drawn again with it.
    const stop = useVaultStatus.subscribe((now, was) => {
      if (now.status?.pending !== was.status?.pending || backupKey(now.status) !== backupKey(was.status) || now.error !== was.error) soon();
    });
    return () => {
      stop();
      clearTimeout(timer);
    };
  }, [client, stamp]);
  useInterval(() => void useHealth.getState().refreshActivity(), POLL_MS, Boolean(client));
  useSaidWhenNotSaved();
}
