// Automations as the core tells them (crates/kasten-core/src/automation).

export type Weekday = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";
export type Every = "day" | "week" | "month";
export type When = { kind: "time"; every: Every; at: string; days?: Weekday[]; day?: number } | { kind: "button" } | { kind: "capture" } | { kind: "tag"; tag: string };
export type Report = "weekly-review" | "sleeping-projects" | "link-suggestions" | "day-summary";
export type Into = "page" | "journal";
export type Engine = "claude-code" | "codex" | "chat";
export type Step =
  | { kind: "add-tag"; tag: string }
  | { kind: "remove-tag"; tag: string }
  | { kind: "move"; project?: string }
  | { kind: "journal"; text: string }
  | { kind: "create"; template: string; title: string; project?: string }
  | { kind: "fill"; what: Report; into: Into }
  | { kind: "ask"; engine: Engine; provider?: string; model?: string };
export type AskStep = Extract<Step, { kind: "ask" }>;

export interface Limits {
  turns: number;
  minutes: number;
  tokens: number;
  dollars: number;
  "runs-a-day": number;
}

/** What the editor changes. */
export interface Draft {
  title: string;
  when: When;
  steps: Step[];
  prompt: string;
  limits: Limits;
  withoutReview: boolean;
}

export type RunState = "running" | "waiting" | "applied" | "discarded" | "nothing" | "failed" | "stopped";
export type Why = "time" | "caught-up" | "button" | "capture" | "tag";

export interface Run {
  id: string;
  path: string;
  title: string;
  why: Why;
  state: RunState;
  started: number;
  ended: number | null;
  subjects: string[];
  engine: Engine | null;
  session: string;
  changes: string | null;
  proposals: string[];
  read: string[];
  wrote: string[];
  did: string[];
  said: string;
  turns: number;
  tokens: number;
  dollars: number | null;
  problem: string | null;
  /** The commit it was written as, which Undo takes back; none in the browser preview. */
  after?: string | null;
}

/** A file in the list. */
export interface Automation {
  path: string;
  /** The file as it was read, to save over and to turn on exactly this. */
  hash: string;
  title: string;
  /** None when the file cannot be read; `problem` says why. */
  draft: Draft | null;
  problem: string | null;
  on: boolean;
  /** It was on and its file changed since, so it waits to be looked at and turned on again. */
  changed: boolean;
  next: number | null;
  last: Run | null;
  waiting: number;
}

/** What a run would do, worked out without doing it. */
export interface Trial {
  /** Each step in words. */
  steps: string[];
  /** The files as the steps would leave them; the chat's own shape of staged changes. */
  changes: import("../chat/types").ChangesView;
  /** What the agent would be sent, when there is one: nothing is sent. */
  prompt: string | null;
  /** What stands in its way, such as no note to try it on. */
  notes: string[];
}

export interface EngineInfo {
  engine: Engine;
  label: string;
  ready: boolean;
  /** Why not, or what to know (who pays, what its provider says of automatic use). */
  note: string | null;
  /** For the chat: the providers that can be picked, the first being the one it asks by itself. */
  providers: string[];
  /** Models it is known to take, though any other can be named; none for the chat, whose providers have lists of their own. */
  models: string[];
  /** The model it asks when none is named, where one is set in Settings. */
  usual: string | null;
}

export interface Estimate {
  /** Tokens a usual run takes, and the most it may. */
  tokens: number;
  most: number;
  /** Dollars, where the engine tells its cost: the cap. */
  dollars: number | null;
  /** Runs in a month of 30 days; none when notes or a button start it. */
  runs: number | null;
}
