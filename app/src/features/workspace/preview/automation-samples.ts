// The browser preview's three sample automations and what came of them.

import type { Draft, Limits, Run, Step, When } from "../../automations/types";

const LIMITS: Limits = { turns: 20, minutes: 10, tokens: 200_000, dollars: 0.5, "runs-a-day": 10 };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** As `Date.getDay` counts. */
const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;

const WEEK = "automations/weekly-review.md";
const TRIAGE = "automations/sort-the-inbox.md";
const READING = "automations/reading-list.md";

export const sampleAutomations = (): { path: string; draft: Draft; on: boolean; changed: boolean }[] => [
  {
    path: WEEK,
    draft: { title: "Weekly review", when: { kind: "time", every: "week", days: ["friday"], at: "16:00" }, steps: [{ kind: "fill", what: "weekly-review", into: "page" }], prompt: "", limits: LIMITS, withoutReview: false },
    on: true,
    changed: false,
  },
  {
    path: TRIAGE,
    draft: {
      title: "Sort the inbox",
      when: { kind: "capture" },
      steps: [{ kind: "ask", engine: "claude-code" }],
      prompt: "Give each new note one or two of the tags I already use, and say which project it belongs to.",
      limits: LIMITS,
      withoutReview: false,
    },
    on: true,
    changed: false,
  },
  {
    path: READING,
    draft: { title: "Reading list", when: { kind: "tag", tag: "paper" }, steps: [{ kind: "journal", text: "To read: {{link}}" }], prompt: "", limits: LIMITS, withoutReview: true },
    on: false,
    changed: false,
  },
];

const run = (id: string, path: string, title: string, started: number, rest: Partial<Run>): Run => ({
  id, path, title, started, ended: started + 4_000, why: "time", state: "applied", subjects: [], engine: null, session: `automation: ${title}`,
  changes: null, proposals: [], read: [], wrote: [], did: [], said: "", turns: 0, tokens: 0, dollars: null, problem: null, ...rest,
});

/** Runs in several states, newest first; the one that waits has its changes under its own id. */
export const sampleRuns = (now: number): Run[] => [
  run("sample-triage-2", TRIAGE, "Sort the inbox", now - HOUR, {
    why: "capture", state: "failed", engine: "claude-code", ended: now - HOUR + 95_000, turns: 20, tokens: 61_000, dollars: 0.21, problem: "It reached the limit of 20 requests, so its changes were thrown away",
  }),
  run("sample-week-2", WEEK, "Weekly review", now - 3 * HOUR, { why: "caught-up", state: "waiting", changes: "sample-week-2", did: ["Put the weekly review together"] }),
  run("sample-triage-1", TRIAGE, "Sort the inbox", now - DAY, {
    why: "capture", engine: "claude-code", ended: now - DAY + 42_000, did: ["Asked Claude Code"], said: "I tagged the two new notes. Both fit tags you already use.", turns: 6, tokens: 23_400, dollars: 0.08,
  }),
  run("sample-reading-2", READING, "Reading list", now - 3 * DAY, { why: "tag", did: ["Added a line to the journal"] }),
  run("sample-reading-1", READING, "Reading list", now - 4 * DAY, { why: "button", state: "nothing" }),
  run("sample-week-1", WEEK, "Weekly review", now - 7 * DAY, { state: "discarded", did: ["Put the weekly review together"] }),
];

/** When `when` comes round next after `now`; null for what no clock starts. */
export function nextTime(when: When, now: number): number | null {
  if (when.kind !== "time") return null;
  const [hours, minutes] = when.at.split(":").map(Number) as [number, number];
  const today = new Date(now);
  // A month's day comes round within 62 days, whatever the months' lengths.
  for (let ahead = 0; ahead <= 62; ahead++) {
    const at = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ahead, hours, minutes);
    const last = new Date(at.getFullYear(), at.getMonth() + 1, 0).getDate();
    const fits = when.every === "day" || (when.every === "week" ? when.days?.includes(DAYS[at.getDay()]!) : at.getDate() === Math.min(when.day ?? 1, last));
    if (fits && at.getTime() > now) return at.getTime();
  }
  return null;
}

const REPORTS = { "weekly-review": "the weekly review", "sleeping-projects": "the projects that sleep", "link-suggestions": "the link suggestions", "day-summary": "the day's summary" };
const ENGINES = { "claude-code": "Claude Code", codex: "Codex", chat: "the built-in chat" };

/** A step in words. */
export function stepWords(step: Step): string {
  switch (step.kind) {
    case "add-tag":
      return `Add the tag ${step.tag}`;
    case "remove-tag":
      return `Remove the tag ${step.tag}`;
    case "move":
      return `Move the note to ${step.project ?? "the Inbox"}`;
    case "journal":
      return "Add a line to today's journal";
    case "create":
      return `Make a page from the template ${step.template}`;
    case "fill":
      return `Put ${REPORTS[step.what]} ${step.into === "page" ? "on a page" : "in today's journal"}`;
    case "ask":
      return `Ask ${ENGINES[step.engine]}`;
  }
}
