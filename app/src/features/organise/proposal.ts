// A proposal that is a plan. It is never accepted as it stands: the person
// looks through it and ticks what they want, so every way to accept one leads
// to the dialog instead.

import type { AgentOp, Proposal } from "../../lib/vault/types";
import { useOrganise } from "./request";

/** Whether an agent's op is a plan for a project. */
export const isPlanOp = (op: Pick<AgentOp, "kind">): boolean => op.kind === "organise_project";

export const isPlan = (p: Pick<Proposal, "op">): boolean => isPlanOp(p.op);

/** The project a plan is for, its sentence, and how many changes it holds; read with care, as an agent wrote it. */
export function planFacts(op: AgentOp): { project: string; note: string | null; changes: number } {
  const plan = (op.plan ?? {}) as { project?: unknown; note?: unknown; changes?: unknown };
  return {
    project: typeof plan.project === "string" ? plan.project : "",
    note: typeof plan.note === "string" && plan.note.trim() ? plan.note.trim() : null,
    changes: Array.isArray(plan.changes) ? plan.changes.length : 0,
  };
}

/** The kinds of change a plan holds, in the order the dialog lists them. */
const KINDS: Record<string, string> = {
  new_page: "New pages",
  merge: "Merge",
  split: "Split",
  move: "Move",
  nest: "Put inside",
  rename: "Rename",
  tag: "Tags",
  link: "Links",
  fix_link: "Broken links",
  lift_tasks: "Tasks",
  layout: "Layout",
  trash: "Trash",
};

/** How many changes of each kind a plan holds; a kind this window does not know is counted with "Other". */
export function planKinds(op: AgentOp): { label: string; n: number }[] {
  const { changes } = (op.plan ?? {}) as { changes?: unknown };
  const counts = new Map<string, number>();
  for (const change of Array.isArray(changes) ? changes : []) {
    const label = KINDS[String((change as { do?: unknown } | null)?.do)] ?? "Other";
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...Object.values(KINDS), "Other"].flatMap((label) => (counts.has(label) ? [{ label, n: counts.get(label)! }] : []));
}

/** Opens the dialog on a waiting plan. */
export function lookAtPlan(p: Pick<Proposal, "id" | "op">): void {
  useOrganise.getState().open({ project: planFacts(p.op).project, proposal: p.id, mode: "ask" });
}
