// A plan: many changes to a project's pages, proposed together and applied as
// one (kasten-core `plan`). An agent proposes one, "Tidy this project" makes
// one by rules, and the person ticks what they want (features/organise).
// Pages are named by the path they have when the plan is made, also after
// another change of the plan moved them.

import type { DraftRule } from "./draft-rule";

/** How a change names a page that another change of the plan makes: `new:<id of that change>`. */
export const NEW_PAGE = "new:";

/** What a change does, by kind. */
export type PlanWhat =
  /** A new page, to gather others under. */
  | { do: "new_page"; title: string; parent?: string | null; body?: string }
  /** To another project (its folder name), or to the library. */
  | { do: "move"; path: string; project?: string | null }
  | { do: "rename"; path: string; title: string }
  /** Inside another page, or with no parent to the top of the project. */
  | { do: "nest"; path: string; parent?: string | null }
  | { do: "tag"; path: string; add?: string[]; remove?: string[] }
  /** The text of `from` at the end of `into`; the pages at `from` go to the trash. */
  | { do: "merge"; into: string; from: string[] }
  /** Sections made sub-pages: those under `headings`, or every one at `level`. */
  | { do: "split"; path: string; headings?: string[]; level?: number | null }
  | { do: "trash"; path: string }
  /** Where `words` stand in the page they become the link; without them it goes to the end. */
  | { do: "link"; path: string; to: string; words?: string | null }
  /** Every link to `target`, which leads nowhere, goes to `to`. */
  | { do: "fix_link"; path: string; target: string; to: string }
  /** Open tasks moved to the end of another page. */
  | { do: "lift_tasks"; path: string; tasks: string[]; into: string }
  | { do: "layout"; path: string; layout?: string | null };

export type PlanKind = PlanWhat["do"];

export type PlanChange = PlanWhat & {
  /** Names the change within its plan, such as `c3`. */
  id: string;
  /** The reason, in a few words. */
  why: string;
  /** The changes this one says it needs, by id; `Stand.needs` has the found ones too. */
  needs?: string[];
};

export interface Plan {
  /** The project's folder name. */
  project: string;
  /** What the plan is after, in a sentence. */
  note?: string | null;
  changes: PlanChange[];
  /** The hash of each page the changes name, as it was when the plan was made. */
  seen: Record<string, string>;
}

/** Whether one change can be made. */
export interface PlanStand {
  id: string;
  /** Why it cannot be made, in a sentence; null when it can. */
  refused: string | null;
  /** Every change this one needs, said or found, by id. */
  needs: string[];
  /** The pages of this change that changed since the plan was made. */
  changed: string[];
}

/** A plan as it stands against the vault now. */
export interface CheckedPlan {
  plan: Plan;
  /** One for each change of the plan, in its order. */
  stands: PlanStand[];
  /** Pages of the project that are locked, and so left alone. */
  locked: number;
  /** Pages of the project that are kept from agents. Counted, never named. */
  hidden: number;
}

export interface PlanApplied {
  /** The changes made, by id. */
  made: string[];
  /** The ticked changes that were not made, and why. */
  left: { id: string; why: string }[];
  /** What went to the trash, by the title and the path each had. */
  trashed: { title: string; path: string }[];
  /** The one commit; `undoCommit` takes it back. Null when nothing was made. */
  commit: string | null;
}

/** What is applied: a proposal that waits, by its id, or a plan the rules made just now. */
export type PlanSource = { proposal: string } | { plan: Plan };

export interface PlanOps {
  /** A waiting proposal's plan, against the vault as it is now. */
  checkPlan(proposal: string): Promise<CheckedPlan>;
  /** What the rules would tidy in a project (its folder name). Reads only. */
  tidyProject(project: string): Promise<CheckedPlan>;
  /** Makes the ticked changes as one commit; a proposal is then decided. */
  applyPlan(source: PlanSource, ticked: string[]): Promise<PlanApplied>;
}

/** What a call about a draft does, for each call of `PlanOps`. */
export const PLAN_RULES = {
  checkPlan: "pass",
  tidyProject: "pass",
  applyPlan: "pass",
} as const satisfies Record<keyof PlanOps, DraftRule>;
