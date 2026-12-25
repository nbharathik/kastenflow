// What History's list of changes is narrowed to: words, who made them, one
// agent, one day; one project is asked of the vault itself, as only it knows
// which files a change touched. Pure.

import { isoDay } from "../../lib/dates";
import type { CommitInfo } from "../../lib/vault/types";
import { describeChange } from "./change-words";
import { shortDay } from "./group";
import { clientOf } from "./words";

export type Who = "all" | "you" | "agents" | "today" | "named";

export interface Narrow {
  /** An agent's name for itself. */
  agent: string | null;
  /** A project's folder, `projects/plan`. */
  project: string | null;
  /** A local day, YYYY-MM-DD. */
  day: string | null;
}

export const NO_NARROW: Narrow = { agent: null, project: null, day: null };

/** Days offered to pick from, the newest first. */
const DAYS = 14;

/** The commits a search and the filters keep. "Today by agents" keeps
 * what agents changed since midnight, local time; `now` is for tests. */
export function filterCommits(commits: readonly CommitInfo[], query: string, who: Who, now: Date = new Date(), by: Pick<Narrow, "agent" | "day"> = NO_NARROW): CommitInfo[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  return commits.filter((c) => {
    if ((who === "you" && c.agent) || ((who === "agents" || who === "today") && !c.agent)) return false;
    if (who === "today" && c.time < midnight) return false;
    if (who === "named" && !c.label) return false;
    if (by.agent !== null && !(c.agent && clientOf(c.author) === by.agent)) return false;
    if (by.day !== null && isoDay(new Date(c.time)) !== by.day) return false;
    if (words.length === 0) return true;
    const change = describeChange(c.summary);
    const text = `${change.subject} ${change.action ?? ""} ${change.detail ?? ""} ${c.author} ${c.label ?? ""}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** The agents and days in the list, to choose from. */
export function filterChoices(commits: readonly CommitInfo[], now: Date = new Date()): { agents: string[]; days: { day: string; label: string }[] } {
  const agents = new Set<string>();
  const days = new Set<string>();
  for (const c of commits) {
    if (c.agent) agents.add(clientOf(c.author));
    days.add(isoDay(new Date(c.time)));
  }
  return { agents: [...agents].sort((a, b) => a.localeCompare(b)), days: [...days].sort().reverse().slice(0, DAYS).map((day) => ({ day, label: shortDay(day, now) })) };
}
