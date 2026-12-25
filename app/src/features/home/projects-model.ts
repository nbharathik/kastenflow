// The rows of Home's Projects: the pinned ones first, then those worked in
// last, each with its next step, how far it is and the day it is due. Pure.

import type { ProjectSummary } from "../../lib/vault/project-types";
import { dueOf, whenOf } from "../projects/hub/hub-groups";
import { progressOf } from "../projects/hub/hub-model";
import { iconOf } from "../workspace/names";

/** Rows shown; the hub has them all. */
export const MOST_PROJECTS = 5;

/** All of it plain values: it is kept and drawn at once the next time (lib/kept-list.ts). */
export interface ProjectLine {
  path: string;
  title: string;
  icon: string;
  /** The task it does next, while that is open. */
  next: { path: string; title: string } | null;
  done: number;
  total: number;
  when: string;
  late: boolean;
}

export function projectLines(list: readonly ProjectSummary[], pinned: readonly string[], propsOf: (path: string) => Readonly<Record<string, unknown>> | undefined, today: string, now: number): ProjectLine[] {
  const pins = new Set(pinned);
  return list
    .filter((s) => !s.archived && s.status !== "Done" && (s.status !== "Paused" || pins.has(s.folder)))
    .sort((a, b) => Number(pins.has(b.folder)) - Number(pins.has(a.folder)) || (b.latest?.modified ?? 0) - (a.latest?.modified ?? 0) || a.title.localeCompare(b.title))
    .slice(0, MOST_PROJECTS)
    .map((s) => {
      const { done, total } = progressOf(s);
      const when = whenOf(s, dueOf(propsOf(s.path)), today, now);
      return {
        path: s.path,
        title: s.title,
        icon: iconOf({ icon: s.icon, kind: "project" }),
        next: s.nextAction && !s.nextAction.done ? { path: s.nextAction.path, title: s.nextAction.title } : null,
        done,
        total,
        when: s.status === "Paused" ? "Paused" : when.text,
        late: s.status !== "Paused" && when.tone === "danger",
      };
    });
}

/** A row as it was kept, or null when it is not one. */
export function readLine(value: unknown): ProjectLine | null {
  if (typeof value !== "object" || value === null) return null;
  const { path, title, icon, next, done, total, when, late } = value as Record<string, unknown>;
  if (typeof path !== "string" || typeof title !== "string" || typeof icon !== "string" || typeof done !== "number" || typeof total !== "number" || typeof when !== "string") return null;
  const step = typeof next === "object" && next !== null ? (next as Record<string, unknown>) : null;
  return { path, title, icon, next: typeof step?.path === "string" && typeof step.title === "string" ? { path: step.path, title: step.title } : null, done, total, when, late: late === true };
}
