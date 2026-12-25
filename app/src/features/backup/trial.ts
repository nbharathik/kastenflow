// What trying the backup found, in one line: Health and Settings say the same.

import type { BackupTrial } from "../../lib/vault/health-types";

/** "today", or "on 3 January", with the year when it is another one. */
function dayWords(at: Date, now: Date): string {
  if (at.toDateString() === now.toDateString()) return "today";
  const year = at.getFullYear() === now.getFullYear() ? undefined : "numeric";
  return `on ${at.toLocaleDateString(undefined, { day: "numeric", month: "long", year })}`;
}

/** "Tried on 3 January: 1,204 files, all there." */
export function triedWords({ at, from, files, changed, problems }: BackupTrial, now = Date.now()): string {
  const when = dayWords(new Date(at), new Date(now));
  const what = from === "file" ? "Backup file tried" : "Tried";
  const count = `${files.toLocaleString("en")} ${files === 1 ? "file" : "files"}`;
  if (problems.length > 0) return `${what} ${when}: ${count} came back, and something is missing.`;
  return `${what} ${when}: ${count}, all there${changed > 0 ? ` (${changed.toLocaleString("en")} changed here since)` : ""}.`;
}
