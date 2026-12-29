// An automation in plain words: one short sentence for the list, the editor
// and the question before it is turned on. It says honestly when nothing is
// looked at before it is written. Pure.

import type { AskStep, Draft, Engine, Into, Report, Run, RunState, Step, When, Why } from "./types";
import { WEEKDAYS } from "./when";

/** In a sentence, and on their own. */
export const ENGINE_NAMES: Record<Engine, string> = { "claude-code": "Claude Code", codex: "Codex", chat: "the built-in chat" };
export const ENGINE_LABELS: Record<Engine, string> = { ...ENGINE_NAMES, chat: "Built-in chat" };

/** What no model of its own means. */
export const USUAL_MODEL = "Your usual model";

/** A few words on the names Claude Code has for its models, after its own guide. */
export const MODEL_WORDS: ReadonlyMap<string, string> = new Map([
  ["haiku", "Fast, for simple tasks"],
  ["sonnet", "For light, clear tasks"],
  ["opus", "For most work"],
  ["fable", "For the hardest work"],
]);

/** A model as it is shown: "Opus" for Claude Code's "opus", any other as it is written. */
export const modelName = (engine: Engine, model: string): string => (engine === "claude-code" && MODEL_WORDS.has(model) ? opening(model) : model);

/** The agent a step asks and with which model: "Claude Code, Opus". */
export function askedWords({ engine, provider, model }: AskStep): string {
  const by = provider ? [ENGINE_LABELS[engine], provider] : [ENGINE_LABELS[engine]];
  return [...by, model ? modelName(engine, model) : USUAL_MODEL.toLowerCase()].join(", ");
}

/** With a capital, for the start of a line. */
export const opening = (words: string): string => words.charAt(0).toUpperCase() + words.slice(1);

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

/** What a report is made from, what it is on a page and what it is in the journal. */
const FILLS: Record<Report, { find: string; page: string; journal: string }> = {
  "weekly-review": { find: "gather your week", page: "a review page", journal: "a review" },
  "sleeping-projects": { find: "find the projects that sleep", page: "a page of them", journal: "a list" },
  "link-suggestions": { find: "find links you could make", page: "a page of them", journal: "a list" },
  "day-summary": { find: "gather your day", page: "a summary page", journal: "a summary" },
};

function fillWords({ what, into }: { what: Report; into: Into }, direct: boolean): string {
  const { find, page, journal } = FILLS[what];
  const made = into === "page" ? page : `${journal} ${direct ? "in" : "for"} the journal`;
  return `${find} and ${direct ? "write" : "propose"} ${made}`;
}

type Plain = Exclude<Step, { kind: "fill" } | { kind: "ask" }>;

/** What a step does to a note or the journal: "add a line to the journal". */
function plainWords(step: Plain, nameOf: NameOf): string {
  switch (step.kind) {
    case "add-tag":
      return `give it ${hash(step.tag)}`;
    case "remove-tag":
      return `take ${hash(step.tag)} off it`;
    case "move":
      return step.project ? `move it to project ${nameOf(step.project)}` : "move it to the Inbox";
    case "journal":
      return "add a line to the journal";
    case "create":
      return `make a page${step.template ? ` from the template ${step.template}` : ""}${step.project ? ` in project ${nameOf(step.project)}` : ""}`;
  }
}

/** What it does and when: "Every Friday at 16:00: gather your week and propose a review page." */
export function sentence(draft: Pick<Draft, "when" | "steps" | "withoutReview">, nameOf: NameOf = asItIs): string {
  const start = whenWords(draft.when);
  if (draft.steps.length === 0) return `${start}: nothing yet.`;
  const direct = draft.withoutReview;
  const does: string[] = [];
  let plain: string[] = [];
  // Steps of the same sort are told in one go: "propose to give it #new and move it to the Inbox".
  const tell = () => {
    if (plain.length > 0) does.push(`${direct ? "" : "propose to "}${list(plain)}`);
    plain = [];
  };
  for (const step of draft.steps) {
    if (step.kind !== "fill" && step.kind !== "ask") {
      plain.push(plainWords(step, nameOf));
      continue;
    }
    tell();
    does.push(step.kind === "fill" ? fillWords(step, direct) : `ask ${ENGINE_NAMES[step.engine]} and propose its changes`);
  }
  tell();
  return `${start}: ${does.join(", then ")}${direct ? ", without asking you" : ""}.`;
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
