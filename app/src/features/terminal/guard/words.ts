// The guardrails in words: what the bar says about a session, and what
// happened to a file.

import type { IconName } from "../../../ui/icons";
import { describeChange } from "../../review/change-words";
import { count } from "../../review/words";
import type { CopyChange, FileWhat, GuardChange, GuardFileState, GuardReport, GuardSession } from "../types";

const CLIENTS: Record<string, string> = { "claude-code": "Claude Code", codex: "Codex", shell: "Shell" };

/** An agent as the person knows it. */
export const clientName = (client: string): string => CLIENTS[client] ?? client;

/** Works in a copy whose changes are neither brought in nor let go. */
export const copyWaits = (session: GuardSession): boolean => session.copy !== null && !session.copySettled;

/** The sessions nobody saw the end of: a copy that waits, and the newest one when the app went while it worked. */
export function leftToSee(all: readonly GuardSession[]): GuardSession[] {
  const newest = all.reduce<GuardSession | null>((last, s) => (last && last.started >= s.started ? last : s), null);
  return all.filter((s) => s.ended !== null && (copyWaits(s) || (s === newest && s.cutShort && s.client !== "shell")));
}

/** What the bar says after the session's name; null when there is nothing to have a bar for. */
export function barWords(report: GuardReport | null): string[] | null {
  const shell = report?.session.client === "shell";
  if (report && copyWaits(report.session)) return [report.session.ended === null ? "Works in a copy of your vault" : "Its changes wait in the copy"];
  if (report && report.count > 0) return [count(report.count, "change"), ...(report.toLookAt > 0 ? [`${report.toLookAt} to look at`] : [])];
  return shell ? null : ["Changes are kept in History"];
}

export const WHAT: Record<FileWhat, { word: string; icon: IconName }> = {
  added: { word: "Added", icon: "plus" },
  edited: { word: "Edited", icon: "edit" },
  deleted: { word: "Deleted", icon: "trash" },
  moved: { word: "Moved", icon: "move" },
};

/** What the agent had done, for a file the app put back: a file that came back had been deleted. */
const HAD: Record<FileWhat, string> = { added: "It was deleted", edited: "It was changed", deleted: "It was added", moved: "It was moved" };

/** What a change touched: one file by its title, or the first and how many more. */
export function changeTitle(change: GuardChange): string {
  const [first, ...more] = change.files;
  if (!first) return describeChange(change.summary).subject;
  return more.length > 0 ? `${first.title} and ${more.length} more` : first.title;
}

/** What happened to it, in a word. */
export function changeWhat(change: GuardChange): string {
  const kinds = new Set(change.files.map((f) => f.what));
  const [only] = kinds;
  if (only === undefined || kinds.size > 1) return "Changed";
  return change.kind === "putBack" ? HAD[only] : WHAT[only].word;
}

export function changeIcon(change: GuardChange): IconName {
  if (change.kind === "putBack") return "restore";
  return change.files.length === 1 ? WHAT[change.files[0]!.what].icon : "edit";
}

/** How a file for agents stands. */
export const FILE_STATE: Record<GuardFileState, string> = {
  missing: "Not there",
  outdated: "Needs writing again",
  ready: "Ready",
  unreadable: "Cannot be read",
};

/** What to do about a file that cannot be read. */
export const unreadable = (path: string): string => `${path} has a mistake in it, so KastenFlow leaves it alone. Correct it, or move it out of the vault, and look again.`;

/** The changes of a copy that would be brought in, with the person's answers. */
export const comesIn = (change: CopyChange, picks: Readonly<Record<string, string>>): boolean => !change.refused && (!change.conflict || picks[change.path] === "agent");
