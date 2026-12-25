// "Back up now": it always answers, one plain sentence whichever way it went
// (done, nothing to do, or the reason with the way on). Also opening the backup
// on GitHub.

import { invoke } from "@tauri-apps/api/core";

import { openUrl } from "../../lib/api";
import type { BackUpNow, NotBackedUp } from "../../lib/vault/backup-types";
import type { NoticeMore } from "../workspace/notices";
import { writeEverything } from "../workspace/page/before-exit";
import { useVaultStatus } from "../workspace/status";
import { useWorkspace } from "../workspace/store";
import { openSettingsAt } from "../workspace/views/settings/jump";
import { backupFileNow, type BackupFile } from "./api";
import { runGetLatest } from "./latest";
import { tellDone, tellNotDone } from "./not-done";
import { message } from "./parts";
import { showBackup } from "./popover-state";
import { useBackupStatus } from "./use-backup-status";

const plural = (n: number) => `${n} change${n === 1 ? "" : "s"}`;

function reason(why: NotBackedUp): string {
  switch (why.kind) {
    case "noHistory":
      return "History is off, so there is nothing to back up. Turn history on in Settings first.";
    case "noBackup":
      return "No backup is set up yet.";
    case "notConfirmed":
      return "This computer has not confirmed the backup this vault points to yet. Confirm it in Settings, Backup and sync.";
    case "lostHistory":
      return "The backup on GitHub is missing some of your history, so nothing was sent. Save this computer's full history as a separate copy on GitHub first.";
    case "behind":
      return "The backup has changes from another computer. Get the latest first, then back up.";
    case "failed":
      return why.message;
  }
}

/** What the person can do about it, on the notice. */
function wayOn(why: NotBackedUp): NoticeMore {
  switch (why.kind) {
    case "noHistory":
      return { action: { label: "Open settings", run: () => openSettingsAt({ group: "history", row: "history.history" }) } };
    case "noBackup":
      return { action: { label: "Set up backup", run: () => void import("./open-wizard").then((m) => m.openWizard()) } };
    case "notConfirmed":
      return { failed: true, action: { label: "Open settings", run: () => openSettingsAt({ group: "backup", row: "backup.remote" }) } };
    case "lostHistory":
      return { failed: true, action: { label: "Choose", run: showBackup } };
    case "behind":
      return { failed: true, action: { label: "Get latest", run: () => void runGetLatest() } };
    case "failed":
      return { failed: true, again: () => void runBackUpNow() };
  }
}

/** The answer in one plain sentence. */
export function sayBackUpNow(answer: BackUpNow): string {
  switch (answer.answer) {
    case "done":
      return `Backed up: ${plural(answer.sent)} sent.`;
    case "nothingToDo":
      return "Nothing to back up: the backup already has every change.";
    case "not":
      return reason(answer.reason);
  }
}

/** The backup file, where this vault has a folder for them: every way that is set up is used. Null without a folder. */
async function writeFile(): Promise<BackupFile | { problem: string } | null> {
  if (!useVaultStatus.getState().status?.backupFolder) return null;
  try {
    return await backupFileNow();
  } catch (err) {
    return { problem: `The backup file could not be written: ${message(err)}` };
  }
}

/** Writes what is typed, backs up, and says how it went. Answers the answer, or null on an error. */
export async function runBackUpNow(): Promise<BackUpNow | null> {
  const again = () => void runBackUpNow();
  try {
    const left = await writeEverything();
    const file = await writeFile();
    const answer = await invoke<BackUpNow>("backup_now");
    const onlyFile = file !== null && answer.answer === "not" && answer.reason.kind === "noBackup";
    if (answer.answer === "not" && !onlyFile) useWorkspace.getState().toast(sayBackUpNow(answer), wayOn(answer.reason));
    else if (file && "problem" in file) useWorkspace.getState().toast(file.problem, { failed: true, again });
    else if (file && onlyFile) tellDone(file.written ? "Backed up: a new backup file is in your folder." : "Nothing to back up: the newest backup file already has every change.", left);
    else tellDone(sayBackUpNow(answer), left);
    return answer;
  } catch (err) {
    tellNotDone(err, again);
    return null;
  } finally {
    void useVaultStatus.getState().refresh();
    void useBackupStatus.getState().refresh();
  }
}

/** The web page of a repository from its clone address in any spelling a backup can have (web or SSH), or null for any other host. */
export function githubPage(remote: string | null): string | null {
  const found = remote?.trim().match(/^(?:(?:https|ssh):\/\/)?(?:[^@/\s]+@)?(?:www\.|ssh\.)?github\.com\.?(?::\d+\/|[:/]\/?)([^/\s]+\/[^/\s]+?)(?:\.git)?\/?$/i);
  return found ? `https://github.com/${found[1]}` : null;
}

/** Opens the backup on GitHub in the browser; says why when it is not on GitHub. */
export function openBackupOnGitHub(remote: string | null): void {
  const page = githubPage(remote);
  if (page) void openUrl(page);
  else useWorkspace.getState().toast("This backup is not on GitHub");
}
