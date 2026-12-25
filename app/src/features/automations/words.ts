// An automation in plain words: one short sentence for the list, the editor
// and the question before it is turned on. It says honestly when nothing is
// looked at before it is written. Pure.

import type { Draft, Engine, Into, Report, Run, RunState, Step, When, Why } from "./types";
import { WEEKDAYS } from "./when";

export const ENGINE_NAMES: Record<Engine, string> = { "claude-code": "Claude Code", codex: "Codex", chat: "the built-in chat" };

/** The name of a project from its folder, for one the window does not know. */
type NameOf = (folder: string) => string;
const asItIs: NameOf = (folder) => folder;

const list = (parts: readonly string[]): string => (parts.length < 2 ? (parts[0] ?? "") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);
const hash = (tag: string) => (tag.trim() ? `#${tag.trim().replace(/^#/, "")}` : "a tag");

function nth(day: number): string {
  const end = day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th";
  return `${day}${end}`;
}

/** What starts it: "Every Friday at 16:00", "When a note gets #later". */
export function whenWords(when: When): string {
  switch (when.kind) {
    case "button":
      return "When you press Run";
    case "capture":
      return "When something is captured";
    case "tag":
      return `When a note gets ${hash(when.tag)}`;
    case "time": {
      const at = when.at ? ` at ${when.at}` : "";
      if (when.every === "month") return `On the ${nth(when.day ?? 1)} of every month${(when.day ?? 1) > 28 ? " (or its last day)" : ""}${at}`;
      const days = WEEKDAYS.filter((day) => when.days?.includes(day.id));
      if (when.every === "day" || days.length === 7) return `Every day${at}`;
      if (days.length === 0) return `Every week${at}`;
      if (days.length === 5 && !days.some((day) => day.id === "saturday" || day.id === "sunday")) return `Every weekday${at}`;
      return `Every ${list(days.map((day) => day.label))}${at}`;
    }
  }
}

const FILLS: Record<Report, Record<Into, string>> = {
  "weekly-review": { page: "fills a weekly review page", journal: "adds a weekly review to the journal" },
  "sleeping-projects": { page: "lists the projects that sleep on a page", journal: "lists the projects that sleep in the journal" },
  "link-suggestions": { page: "lists links you could make on a page", journal: "lists links you could make in the journal" },
  "day-summary": { page: "sums up the day on a page", journal: "sums up the day in the journal" },
};

/** What a step does, as the sentence says it: "adds a line to the journal". */
export function stepWords(step: Step, nameOf: NameOf = asItIs): string {
  switch (step.kind) {
    case "add-tag":
      return `gives it ${hash(step.tag)}`;
    case "remove-tag":
      return `takes ${hash(step.tag)} off it`;
    case "move":
      return step.project ? `moves it to project ${nameOf(step.project)}` : "moves it to the Inbox";
    case "journal":
      return "adds a line to the journal";
    case "create":
      return `makes a page${step.template ? ` from the template ${step.template}` : ""}${step.project ? ` in project ${nameOf(step.project)}` : ""}`;
    case "ask":
      return `asks ${ENGINE_NAMES[step.engine]}`;
    case "fill":
      return FILLS[step.what][step.into];
  }
}

/** What it does and when: "Every Friday at 16:00, fills a weekly review page and waits for your look." */
export function sentence(draft: Pick<Draft, "when" | "steps" | "withoutReview">, nameOf: NameOf = asItIs): string {
  const start = whenWords(draft.when);
  if (draft.steps.length === 0) return `${start}. It does nothing yet.`;
  const does = draft.steps.map((step) => stepWords(step, nameOf));
  if (!draft.withoutReview) return `${start}, ${list([...does, "waits for your look"])}.`;
  return `${start}, ${list(does)}. This is written at once, without your look.`;
}

export const STATE_WORDS: Record<RunState, string> = {
  running: "Running",
  waiting: "Waits for your look",
  applied: "Written",
  discarded: "Discarded",
  nothing: "Nothing to change",
  failed: "Failed",
  stopped: "Stopped",
};

export const WHY_WORDS: Record<Why, string> = {
  time: "On time",
  "caught-up": "Caught up, its time had passed",
  button: "You pressed Run",
  capture: "Something was captured",
  tag: "A note got its tag",
};

const some = (n: number, one: string) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;

/** How long a run took: "8 seconds", "2 min 5 s". */
export function lengthWords(run: Pick<Run, "started" | "ended">, now = Date.now()): string {
  const seconds = Math.max(0, Math.round(((run.ended ?? now) - run.started) / 1000));
  if (seconds < 1) return "under a second";
  if (seconds < 60) return some(seconds, "second");
  const rest = seconds % 60;
  return `${Math.floor(seconds / 60)} min${rest ? ` ${rest} s` : ""}`;
}

/** With a capital, for the start of a line. */
export const opening = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

export const dollarsWords = (dollars: number): string => (dollars > 0 && dollars < 0.01 ? "under $0.01" : `$${dollars.toFixed(2)}`);

/** What an engine used, the cost marked as the estimate it is. Empty where no model was asked. */
export function usedWords(run: Pick<Run, "turns" | "tokens" | "dollars">): string {
  if (run.turns === 0 && run.tokens === 0) return "";
  const parts = [some(run.turns, "request"), some(run.tokens, "token")];
  if (run.dollars !== null) parts.push(`about ${dollarsWords(run.dollars)} (an estimate)`);
  return parts.join(", ");
}

/** "Results waiting from Weekly review", for one or for several. */
export function waitingWords(titles: readonly string[]): string {
  if (titles.length <= 2) return `Results waiting from ${list(titles)}`;
  return `Results waiting from ${titles[0]} and ${titles.length - 1} more`;
}
