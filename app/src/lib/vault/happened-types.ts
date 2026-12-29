// What happened in the vault between two days (the core's `happened`): read
// from the vault's own history and files, nothing is written and no model is
// asked. The reviews show it, and agents are given the same.

/** Who changed something: the person, an agent, or one after the other. */
export type HappenedBy = "you" | "agent" | "both";

/** A page (or whiteboard, deck, diagram, document) as it is now, with what was done to it in these days. */
export interface HappenedPage {
  path: string;
  title: string;
  icon: string | null;
  /** The note's own kind, or `board`, `deck`, `diagram`, `latex`. */
  kind: string;
  /** Its project's folder name. */
  project: string | null;
  /** Its latest change in these days, in milliseconds since the Unix epoch. */
  at: number;
  /** The day of that change where the person is, YYYY-MM-DD. */
  day: string;
  by: HappenedBy;
  /** The names of the agents that changed it. */
  agents: string[];
  /** The entry of the history with its latest change; null while that waits to be kept, or with no history. */
  commit: string | null;
  /** `text`, or `properties` or `moved` when its words stayed as they were. */
  what: "text" | "properties" | "moved";
  words: number;
}

/** A to-do line ticked, or a task page marked Done. */
export interface HappenedTodo {
  text: string;
  /** The page it is in (the task page itself). */
  path: string;
  title: string;
  project: string | null;
  day: string;
  at: number;
  /** The agent that ticked it; null for the person. */
  agent: string | null;
  commit: string | null;
  /** It is a page of its own, not a line. */
  task: boolean;
}

/** A project something happened in. */
export interface HappenedProject {
  folder: string;
  path: string;
  title: string;
  icon: string | null;
  written: number;
  changed: number;
  done: number;
  /** What its own page says now and did not before, a few words each: "Status: Active to Paused". */
  moves: string[];
}

export interface HappenedAgent {
  /** The name it connected under. */
  client: string;
  /** Paths of what it wrote or changed that still stands. */
  paths: string[];
  done: number;
}

export interface Happened {
  /** The first and the last day, both included, YYYY-MM-DD. */
  from: string;
  to: string;
  project: string | null;
  /** Pages and other things made in these days, newest first. */
  written: HappenedPage[];
  /** Those there before, changed in these days. */
  changed: HappenedPage[];
  /** Days of the journal written in, newest day first. */
  journal: HappenedPage[];
  done: HappenedTodo[];
  projects: HappenedProject[];
  agents: HappenedAgent[];
  /** Pages begun and left: a few words at most, and not touched for a day or more. Not only from these days: up to a month back. */
  begun: HappenedPage[];
  /** How many went to the trash. */
  trashed: number;
  /** The vault keeps no history: only the days its files name are known, so no ticks and no agents. */
  history: boolean;
}

/** What to look back over. */
export interface HappenedAsk {
  /** `day` (today), `week` (seven days, today the last), `review` (since the project's last review, or a week), or a first day, YYYY-MM-DD. */
  since: string;
  /** The last day; today when left out. */
  to?: string;
  /** A project's folder name; the whole vault when left out. */
  project?: string | null;
}
