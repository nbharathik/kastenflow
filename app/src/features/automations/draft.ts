// What the editor knows of a draft: a new one, the steps that fit its start,
// and what stands in the way of saving it, said beside the field it is about.
// The core checks a file again before it takes it. Pure.

import type { AskStep, Draft, Limits, Report, Step, When } from "./types";
import { hasNote, isTime } from "./when";

export const LIMITS: Limits = { turns: 20, minutes: 10, tokens: 200_000, dollars: 0.5, "runs-a-day": 10 };

/** The least and the most each limit may be, as the core has them. */
export const LIMIT_FIELDS: readonly { key: keyof Limits; label: string; min: number; max: number; step: number; agent: boolean }[] = [
  { key: "minutes", label: "Minutes a run may take", min: 1, max: 30, step: 1, agent: false },
  { key: "runs-a-day", label: "Runs a day, not counting when you press Run", min: 1, max: 50, step: 1, agent: false },
  { key: "turns", label: "Requests to the model in a run", min: 1, max: 50, step: 1, agent: true },
  { key: "tokens", label: "Tokens in a run, read and written", min: 1_000, max: 1_000_000, step: 1_000, agent: true },
  { key: "dollars", label: "US dollars a run, where the engine tells its cost", min: 0.01, max: 5, step: 0.01, agent: true },
];

export const emptyDraft = (): Draft => ({ title: "", when: { kind: "time", every: "week", days: ["friday"], at: "16:00" }, steps: [], prompt: "", limits: { ...LIMITS }, withoutReview: false });

export type StepKind = Step["kind"];

export const STEP_NAMES: Record<StepKind, string> = {
  "add-tag": "Add a tag",
  "remove-tag": "Remove a tag",
  move: "Move the note",
  journal: "Add a journal line",
  create: "New page from a template",
  fill: "Fill in from your notes",
  ask: "Ask an agent",
};

export const REPORTS: readonly { id: Report; label: string }[] = [
  { id: "weekly-review", label: "Weekly review" },
  { id: "sleeping-projects", label: "Projects that sleep" },
  { id: "link-suggestions", label: "Links you could make" },
  { id: "day-summary", label: "Summary of the day" },
];

/** These change the note that started it, so they need one. */
const NEEDS_NOTE: ReadonlySet<StepKind> = new Set(["add-tag", "remove-tag", "move"]);

export const asks = (draft: Pick<Draft, "steps">): AskStep | undefined => draft.steps.find((step) => step.kind === "ask");

/** The steps that can be added: those that fit the start, and an agent only once. */
export function stepsFor(draft: Pick<Draft, "when" | "steps">): StepKind[] {
  const kinds = Object.keys(STEP_NAMES) as StepKind[];
  return kinds.filter((kind) => (hasNote(draft.when) || !NEEDS_NOTE.has(kind)) && !(kind === "ask" && asks(draft)));
}

export function newStep(kind: StepKind): Step {
  switch (kind) {
    case "add-tag":
    case "remove-tag":
      return { kind, tag: "" };
    case "move":
      return { kind };
    case "journal":
      return { kind, text: "" };
    case "create":
      return { kind, template: "", title: "" };
    case "fill":
      return { kind, what: "weekly-review", into: "page" };
    case "ask":
      return { kind, engine: "claude-code" };
  }
}

/** The steps with a new one: an agent is always last. An agent's work is always looked at. */
export function withStep(draft: Draft, step: Step): Draft {
  if (step.kind === "ask") return { ...draft, steps: [...draft.steps, step], withoutReview: false };
  const at = draft.steps.findIndex((s) => s.kind === "ask");
  const steps = [...draft.steps];
  steps.splice(at < 0 ? steps.length : at, 0, step);
  return { ...draft, steps };
}

/** Whether the step at `at` can go one place up or down: none passes the agent. */
export function canMove(steps: readonly Step[], at: number, by: -1 | 1): boolean {
  const other = steps[at + by];
  return other !== undefined && other.kind !== "ask" && steps[at]?.kind !== "ask";
}

export function moved<T>(list: readonly T[], at: number, by: -1 | 1): T[] {
  const next = [...list];
  [next[at], next[at + by]] = [next[at + by]!, next[at]!];
  return next;
}

export interface Problems {
  title?: string;
  when?: string;
  /** By the step's place. */
  steps: Record<number, string>;
  /** Of the list as a whole. */
  none?: string;
  prompt?: string;
  model?: string;
  limits: Partial<Record<keyof Limits, string>>;
}

const cleanTag = (tag: string) => tag.trim().replace(/^#/, "").toLowerCase();
const badTag = (tag: string): string | undefined => (!cleanTag(tag) ? "Name a tag" : /[\s,#[\]{}]/.test(cleanTag(tag)) ? "A tag has no spaces, commas or brackets" : undefined);

function whenProblem(when: When): string | undefined {
  if (when.kind === "tag") return badTag(when.tag);
  if (when.kind !== "time") return undefined;
  if (!isTime(when.at)) return "Pick a time of day";
  if (when.every === "week" && !when.days?.length) return "Pick at least one day";
  if (when.every === "month" && !(Number.isInteger(when.day) && when.day! >= 1 && when.day! <= 31)) return "Pick a day from 1 to 31";
  return undefined;
}

/** Whether a step cannot stand under this start: said at once, not only when saving. */
export const misfit = (step: Step, when: When): string | undefined =>
  !hasNote(when) && NEEDS_NOTE.has(step.kind) ? "No note starts this automation, so there is none to change. Take the step out, or start it with a tag or a capture." : undefined;

function stepProblem(step: Step, when: When): string | undefined {
  const no = misfit(step, when);
  if (no) return no;
  const texts = step.kind === "journal" ? step.text : step.kind === "create" ? step.title : "";
  if (!hasNote(when) && /\{\{(title|link)\}\}/.test(texts)) return "{{title}} and {{link}} are of the note that starts it, and no note does";
  switch (step.kind) {
    case "add-tag":
      return badTag(step.tag) ?? (when.kind === "tag" && cleanTag(when.tag) === cleanTag(step.tag) ? "This tag starts it, so adding it again would start it again" : undefined);
    case "remove-tag":
      return badTag(step.tag);
    case "journal":
      return step.text.trim() ? undefined : "Write the line to add";
    case "create":
      return !step.template ? "Pick a template" : step.title.trim() ? undefined : "Give the page a title";
    default:
      return undefined;
  }
}

/** What stands against `name` as a model's name. */
export const modelProblem = (name: string): string | undefined => (/^-|\s/.test(name) ? "A model’s name has no spaces, and does not begin with a dash" : undefined);

export function problemsOf(draft: Draft): Problems {
  const found: Problems = { steps: {}, limits: {} };
  if (!draft.title.trim()) found.title = "Give it a name";
  const when = whenProblem(draft.when);
  if (when) found.when = when;
  if (draft.steps.length === 0) found.none = "Add at least one step";
  draft.steps.forEach((step, at) => {
    const problem = stepProblem(step, draft.when);
    if (problem) found.steps[at] = problem;
  });
  const model = modelProblem(asks(draft)?.model ?? "");
  if (model) found.model = model;
  if (asks(draft) && !draft.prompt.trim()) found.prompt = "Write what the agent should do";
  for (const { key, min, max } of LIMIT_FIELDS) {
    const value = draft.limits[key];
    if (!(value >= min && value <= max) || (key !== "dollars" && !Number.isInteger(value))) found.limits[key] = `From ${min.toLocaleString()} to ${max.toLocaleString()}`;
  }
  return found;
}

export const isFine = (found: Problems): boolean => !found.title && !found.when && !found.none && !found.prompt && !found.model && Object.keys(found.steps).length === 0 && Object.keys(found.limits).length === 0;

/** The draft as it is saved: names and tags without what was typed around them. */
export function tidied(draft: Draft): Draft {
  const tag = (text: string) => text.trim().replace(/^#/, "");
  return {
    ...draft,
    title: draft.title.trim(),
    when: draft.when.kind === "tag" ? { kind: "tag", tag: tag(draft.when.tag) } : draft.when,
    steps: draft.steps.map((step) => (step.kind === "add-tag" || step.kind === "remove-tag" ? { ...step, tag: tag(step.tag) } : step)),
    prompt: asks(draft) ? draft.prompt.trim() : "",
    withoutReview: draft.withoutReview && !asks(draft),
  };
}
