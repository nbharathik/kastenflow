// Many to-dos changed as one: what the Tasks view does with everything picked.
// The shapes of kasten-core's `change_tasks` (engine/task_many.rs).

import type { DraftRule } from "./draft-rule";
import type { NoteFile } from "./note-types";

/** The most to-dos and pages one change names. */
export const MAX_TASK_CHANGES = 500;

/** One to-do, by its page as it was read (`base` is its hash) and its line in the body then, from 0. */
export interface TodoChange {
  path: string;
  base: string;
  line: number;
  /** Ticked or unticked; left out, the box stays. */
  done?: boolean;
  /** Its new day, or null to take the day off; left out, the day stays. */
  day?: string | null;
}

/** The properties a `#task` page gets; null takes one away. */
export interface PageChange {
  path: string;
  props: Record<string, unknown>;
}

export interface TasksChanged {
  /** The pages it changed, as they are now. */
  notes: NoteFile[];
  /** The next ones that to-dos which repeat wrote. */
  next: { path: string; due: string }[];
  /** The one commit, for Undo; null when nothing changed, without history, and in the browser preview. */
  commit: string | null;
}

export interface TaskOps {
  /** Changes the to-dos and the task pages together or not at all. Refused whole when a page is no longer as `base` says. */
  changeTasks(todos: TodoChange[], pages: PageChange[]): Promise<TasksChanged>;
}

/** What a call about a draft does, for each call of `TaskOps`: a draft has no to-dos yet. */
export const TASK_RULES = {
  changeTasks: "pass",
} as const satisfies Record<keyof TaskOps, DraftRule>;
