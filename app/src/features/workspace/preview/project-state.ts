// The checks `set_project_state` makes (kasten-core engine/projects.rs), for
// the browser preview: fixed vocabularies, real days, and a next action that
// is a `task` note.

import { PROJECT_HEALTHS, PROJECT_STATUSES, type ProjectStateChange } from "../../../lib/vault/project-types";
import type { NoteMeta } from "../../../lib/vault/types";
import { dayOf } from "../../../lib/dates";
import { isRealDay } from "../../../lib/due";
import { oneLine } from "./project-standing";

/** The property each key of a change is stored under; `null` removes it. */
export function stateProps(change: ProjectStateChange): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  const word = (key: string, value: string | null | undefined, allowed: readonly string[], label: string) => {
    if (value === undefined) return;
    if (value === null) {
      out[key] = null;
      return;
    }
    const found = allowed.find((a) => a.toLowerCase() === value.trim().toLowerCase());
    if (!found) throw new Error(`A project's ${label} is one of: ${allowed.join(", ")}`);
    out[key] = found;
  };
  const date = (key: string, value: string | null | undefined, label: string) => {
    if (value === undefined) return;
    if (value !== null && !isRealDay(value.trim())) throw new Error(`The ${label} is a day written YYYY-MM-DD`);
    out[key] = value === null ? null : value.trim();
  };
  word("status", change.status, PROJECT_STATUSES, "status");
  word("health", change.health, PROJECT_HEALTHS, "health");
  date("last_review", change.reviewed, "last review");
  date("review_after", change.reviewAfter, "next review");
  date("paused_until", change.pausedUntil, "day a paused project comes back");
  if (change.pausedFor !== undefined) out.paused_for = change.pausedFor === null ? null : reasonOf(change.pausedFor);
  return out;
}

/** A pause's reason on one line. */
function reasonOf(value: string): string {
  const line = oneLine(value);
  if (!line || [...line].length > 200) throw new Error("What a project is paused for is a few words, at most 200 characters");
  return line;
}

const isPaused = (status: unknown) => typeof status === "string" && status.trim().toLowerCase() === "paused";

/** `changes` with a pause's day and reason taken away where they no longer hold (the core's `settle_pause`): the project is not Paused any more, or it is paused anew. */
export function settlePause(changes: Record<string, unknown>, had: Readonly<Record<string, unknown>>, today: string): Record<string, unknown> {
  const keys = ["paused_until", "paused_for"];
  const was = isPaused(had.status);
  const paused = "status" in changes ? isPaused(changes.status) : was;
  if (!paused && keys.some((k) => typeof changes[k] === "string")) throw new Error("Only a Paused project has a day it comes back and a reason; set the status to Paused with them");
  const until = typeof had.paused_until === "string" ? dayOf(had.paused_until) : null;
  const over = until !== null && until <= today;
  if (!("status" in changes) || (paused && was && !over)) return changes;
  const stale = keys.filter((k) => k in had && !(k in changes));
  return { ...changes, ...Object.fromEntries(stale.map((k) => [k, null])) };
}

/** The task note a reference names: its path, id or (unique) title. */
export function findTask(notes: readonly NoteMeta[], reference: string): NoteMeta {
  const wanted = reference.trim();
  const tasks = notes.filter((n) => n.kind !== "template" && n.tags.some((t) => t.toLowerCase() === "task"));
  const found = tasks.find((n) => n.path === wanted) ?? tasks.find((n) => n.id === wanted);
  if (found) return found;
  const titled = tasks.filter((n) => n.title.toLowerCase() === wanted.toLowerCase());
  if (titled.length === 1) return titled[0]!;
  if (titled.length > 1) throw new Error(`Several tasks are called “${wanted}”; name one by path: ${titled.map((n) => n.path).join(", ")}`);
  throw new Error(`“${wanted}” is not a task note: a project's next action is a note tagged #task`);
}
