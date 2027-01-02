// How much agents may do: the words for each mode, the time box for Auto, and
// the arithmetic of "until" (the core decides what holds; this only says it and
// builds what the person picked). The same three words stand in Settings, in
// the panel at the side and in a chat's message box. The files keep the names
// they always had: review, balanced and autonomous.

import type { AgentMode, AgentPolicy, AgentPolicyView } from "../../lib/vault/types";
import type { IconName } from "../../ui/Icon";

export const MODE_NAMES: Record<AgentMode, string> = {
  review: "Ask first",
  balanced: "Balanced",
  autonomous: "Auto",
};

export const MODE_ICONS: Record<AgentMode, IconName> = { review: "hand", balanced: "gauge", autonomous: "zap" };

/** One plain sentence for each. */
export const MODE_SENTENCES: Record<AgentMode, string> = {
  review: "Every change waits for your OK.",
  balanced: "Small changes go in by themselves. Big or risky ones wait for you.",
  autonomous: "Agents work by themselves, and you can undo it all. A restore point is saved first.",
};

export type TimeBox = "hour" | "eight" | "open";

export const TIME_BOXES: readonly { id: TimeBox; label: string }[] = [
  { id: "hour", label: "1 hour" },
  { id: "eight", label: "8 hours" },
  { id: "open", label: "Until I turn it off" },
];

const HOUR = 3_600_000;

/** The `until` a time box means when picked at `now`: null is without end. */
export function untilFor(box: TimeBox, now: number): string | null {
  if (box === "open") return null;
  return new Date(now + (box === "hour" ? HOUR : 8 * HOUR)).toISOString();
}

/** Milliseconds for an `until`, or null when it is empty or cannot be read. */
export function timeOf(until: string | null): number | null {
  if (!until) return null;
  const text = until.trim().replace(" ", "T");
  // The core reads a time with no zone as UTC (a date alone is its midnight, UTC); so does this.
  const zoned = !text.includes("T") || /(?:Z|[+-]\d{2}(?::?\d{2})?)$/i.test(text) ? text : `${text}Z`;
  const ms = Date.parse(zoned);
  return Number.isNaN(ms) ? null : ms;
}

/** The time box that shows as picked for an `until` set at some time: none means without end, a short wait is the hour. */
export function boxOf(until: string | null, now: number): TimeBox {
  const end = timeOf(until);
  if (end === null) return "open";
  return end - now <= 90 * 60_000 ? "hour" : "eight";
}

/** Whether an `until` has passed (one that cannot be read counts as passed). */
export function ended(until: string | null, now: number): boolean {
  if (!until) return false;
  const end = timeOf(until);
  return end === null || now >= end;
}

/** Whether autonomous agents are at work anywhere now, as the core said when it was last asked, and the clock since. */
export function autonomousOn(view: AgentPolicyView | null, now: number): boolean {
  if (!view) return false;
  const anywhere = view.active === "autonomous" || view.autonomousProjects.length > 0;
  return anywhere && !ended(view.until, now);
}

const CLOCK = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const DAY_CLOCK = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
const DATE_CLOCK = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** "until 3:45 PM", "until Thu 9:00 AM", or "until you turn it off". */
export function untilWords(until: string | null, now: number): string {
  const end = timeOf(until);
  if (end === null) return "until you turn it off";
  const when = new Date(end);
  const sameDay = when.toDateString() === new Date(now).toDateString();
  if (sameDay) return `until ${CLOCK.format(when)}`;
  return `until ${(end - now < 6 * 24 * HOUR ? DAY_CLOCK : DATE_CLOCK).format(when)}`;
}

/** Where autonomous agents work: everything, or the projects (by their titles). */
export function scopeWords(view: AgentPolicyView, titleOf: (folder: string) => string): string {
  if (view.active === "autonomous") return "all your notes";
  return view.autonomousProjects.map(titleOf).join(", ");
}

const WAITS: Record<AgentMode, string> = {
  review: "Every change an agent makes waits here until you accept it.",
  balanced: "An agent's change waits here when it is big or risky: rewriting a whole note, removing much of one, or changing many at once. The rest is in History, where it can be undone.",
  autonomous: "Agents may work by themselves now, so what they change is saved at once. It is in History, where it can be undone.",
};
const WAITS_THERE: Record<AgentMode, string> = {
  review: "every change waits here",
  balanced: "only big or risky changes wait here",
  autonomous: "agents may work by themselves now",
};
/** Projects named before "and 2 more". */
const NAMED = 3;

/** What waits for a person, as it holds now: the vault's rule, then the projects with another rule. `titleOf` is null for a project that is gone. */
export function waitWords(view: AgentPolicyView | null, titleOf: (folder: string) => string | null): string[] {
  const here = view?.active ?? "balanced";
  const said = [WAITS[here]];
  for (const mode of ["review", "balanced", "autonomous"] as const) {
    if (mode === here) continue;
    const titles = Object.entries(view?.projects ?? {})
      // Auto that does not hold (its time is over) is Balanced.
      .filter(([folder, set]) => (set === "autonomous" && !view?.autonomousProjects.includes(folder) ? "balanced" : set) === mode)
      .map(([folder]) => titleOf(folder))
      .filter((title) => title !== null)
      .sort((a, b) => a.localeCompare(b));
    if (titles.length === 0) continue;
    const more = titles.length > NAMED ? ` and ${titles.length - NAMED} more` : "";
    said.push(`In ${titles.slice(0, NAMED).join(", ")}${more}, ${WAITS_THERE[mode]}.`);
  }
  return said;
}

/** The policy with every autonomous scope turned down to balanced, for "Turn off". */
export function turnedOff(policy: AgentPolicy): AgentPolicy {
  const projects = Object.fromEntries(Object.entries(policy.projects).filter(([, mode]) => mode !== "autonomous"));
  return { mode: policy.mode === "autonomous" ? "balanced" : policy.mode, until: null, projects };
}

/** The policy when the vault's mode is picked. Auto brings its time box (an hour until another is chosen). */
export function withMode(policy: AgentPolicy, mode: AgentMode, box: TimeBox, now: number): AgentPolicy {
  return { ...policy, mode, until: mode === "autonomous" ? untilFor(box, now) : null };
}

/** The policy with one project's own mode, or none to follow the vault's. */
export function withProject(policy: AgentPolicy, folder: string, mode: AgentMode | null, box: TimeBox, now: number): AgentPolicy {
  const projects = { ...policy.projects };
  if (mode === null) delete projects[folder];
  else projects[folder] = mode;
  // A time box belongs to autonomous work: the first autonomous scope starts one, the last one to go ends it.
  const was = policy.mode === "autonomous" || Object.values(policy.projects).includes("autonomous");
  const is = policy.mode === "autonomous" || Object.values(projects).includes("autonomous");
  const until = !is ? null : was ? policy.until : untilFor(box, now);
  return { ...policy, projects, until };
}
