// One project as the page of all projects knows it: its summary, its next
// steps, its deadline, what was worked on last and whether it needs a look.
// Every way to look at the projects is drawn from this. Pure, unit tested.

import { addDays, dayOf } from "../../../../lib/dates";
import type { ProjectStanding, ProjectSummary } from "../../../../lib/vault/project-types";
import type { NoteMeta } from "../../../../lib/vault/types";
import type { ListedTask } from "../../../dashboard/task-rows";
import { byDay, lineItems, noteItem, TASK_TAG, type TaskItem, type TaskKeys } from "../../tasks/model";
import { dueOf } from "../hub-groups";

/** Something in a project, as a card and the peek show it. */
export interface RecentThing {
  path: string;
  title: string;
  /** The note's own kind, or `board`, `deck`, `diagram`. */
  kind: string;
  icon: string | null;
  modified: number;
}

/** Why a project needs a look, the most pressing first. */
export type NeedKind = "overdue" | "proposals" | "soon" | "late-steps" | "no-step" | "quiet";
export interface Need {
  kind: NeedKind;
  /** The reason in words: "Due in 3 days". */
  text: string;
  /** What settles it. */
  settle: "move-day" | "review" | "open-step" | "add-step" | "pause";
}

/** The next day that is fixed: a dated page, never a to-do. */
export interface FixedDay {
  title: string;
  day: string;
  path: string;
}

export interface ProjectItem {
  folder: string;
  title: string;
  s: ProjectSummary;
  /** The project page; null for a moment, until the notes are read. */
  note: NoteMeta | null;
  /** The deadline, and the property that holds it (`due` where there is none yet). */
  due: string | null;
  dueKey: "due" | "end";
  start: string | null;
  tags: readonly string[];
  /** What is open, in the order it is to be done. */
  steps: readonly TaskItem[];
  /** The first of them, or the one the person picked. */
  next: TaskItem | null;
  /** `next` is the first open one, not one the person picked. */
  guessed: boolean;
  /** What was worked on last, newest first; the project page itself is not among them. */
  recent: readonly RecentThing[];
  /** What the person worked on last themselves; the newest thing where that is not known. */
  last: RecentThing | null;
  fixed: FixedDay | null;
  /** What agents propose here, waiting for an answer. */
  proposals: number;
  /** The newest sentence under "Updates". */
  standing: ProjectStanding | null;
  need: Need | null;
}

export const RECENT = 3;
export const SOON_DAYS = 7;
export const QUIET_DAYS = 14;
/** How many projects "Needs a look" names at most. */
export const NEEDS_SHOWN = 5;
const DAY_MS = 86_400_000;

/** A project that is being worked on: neither paused, done nor archived. */
export const isActive = (s: ProjectSummary): boolean => !s.archived && s.status === "Active";

/** The pages and to-dos of each project, sorted once for all of them. */
export interface Parts {
  steps: ReadonlyMap<string, TaskItem[]>;
  recent: ReadonlyMap<string, RecentThing[]>;
  /** The to-dos are not read yet: that a project has no step says nothing. */
  waiting?: boolean;
  fixed?: ReadonlyMap<string, FixedDay>;
  proposals?: ReadonlyMap<string, number>;
}

const push = <T>(map: Map<string, T[]>, key: string, value: T) => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};

/** The project a vault path is in. */
export const folderOf = (path: string): string | null => /^projects\/([^/]+)\//.exec(path)?.[1] ?? null;

/** One pass over the notes and to-dos. `files` are whiteboards, decks and diagrams. */
export function partsOf(notes: readonly NoteMeta[], lines: readonly ListedTask[], files: readonly RecentThing[], keys: TaskKeys): Parts {
  const steps = new Map<string, TaskItem[]>();
  const recent = new Map<string, RecentThing[]>();
  // A to-do ticked a moment ago is not the next step any more, though lists keep its place.
  for (const item of lineItems(lines.filter((l) => !l.done))) {
    const folder = folderOf(item.path);
    if (folder) push(steps, folder, item);
  }
  for (const note of notes) {
    const folder = note.project;
    if (!folder || note.kind === "template") continue;
    if (note.tags.some((t) => t.toLowerCase() === TASK_TAG)) {
      const item = noteItem(note, keys);
      if (item.status === "todo" || item.status === "doing") push(steps, folder, item);
    }
    if (note.kind !== "project") push(recent, folder, { path: note.path, title: note.title, kind: note.kind, icon: note.icon, modified: note.modified });
  }
  for (const file of files) {
    const folder = folderOf(file.path);
    if (folder) push(recent, folder, file);
  }
  // By day; those without one stay as they stand in their pages, what is being done before what is not.
  const order = (a: TaskItem, b: TaskItem) => (a.due || b.due ? byDay(a, b) : Number(b.status === "doing") - Number(a.status === "doing") || (a.path === b.path ? (a.line?.line ?? 0) - (b.line?.line ?? 0) : a.path < b.path ? -1 : 1));
  for (const list of steps.values()) list.sort(order);
  for (const list of recent.values()) list.sort((a, b) => b.modified - a.modified).splice(12);
  return { steps, recent };
}

const days = (n: number) => `${n} ${n === 1 ? "day" : "days"}`;
/** Whole days from `a` to `b`. */
export const between = (a: string, b: string): number => Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);

/** Why the project needs a look; null when it does not. */
export function needOf(item: Omit<ProjectItem, "need">, today: string, now: number, waiting = false): Need | null {
  const { s, due, steps } = item;
  if (!isActive(s)) return null;
  if (due && due < today) return { kind: "overdue", text: `Deadline passed ${days(between(due, today))} ago`, settle: "move-day" };
  if (item.proposals > 0) return { kind: "proposals", text: item.proposals === 1 ? "A proposal waits" : `${item.proposals} proposals wait`, settle: "review" };
  if (due && due <= addDays(today, SOON_DAYS)) return { kind: "soon", text: due === today ? "Due today" : `Due in ${days(between(today, due))}`, settle: steps.length > 0 ? "open-step" : "add-step" };
  const late = steps.filter((t) => t.due !== null && t.due < today).length;
  if (late > 0) return { kind: "late-steps", text: `${late} ${late === 1 ? "to-do is" : "to-dos are"} overdue`, settle: "open-step" };
  if (steps.length === 0 && !waiting) return { kind: "no-step", text: "No next step", settle: "add-step" };
  const quiet = s.latest ? Math.floor((now - s.latest.modified) / DAY_MS) : 0;
  if (quiet > QUIET_DAYS) return { kind: "quiet", text: `Quiet for ${days(quiet)}`, settle: "pause" };
  return null;
}

export function itemOf(s: ProjectSummary, note: NoteMeta | null, parts: Parts, today: string, now: number): ProjectItem {
  const steps = parts.steps.get(s.folder) ?? [];
  const picked = s.nextAction && !s.nextAction.done ? steps.find((t) => t.note?.path === s.nextAction!.path) : undefined;
  const recent = parts.recent.get(s.folder) ?? [];
  const mine = s.mine && { ...s.mine, icon: recent.find((r) => r.path === s.mine!.path)?.icon ?? null };
  const item = {
    folder: s.folder,
    title: s.title,
    s,
    note,
    due: dueOf(note?.props),
    dueKey: dayOf(note?.props.due) === null && dayOf(note?.props.end) !== null ? ("end" as const) : ("due" as const),
    start: dayOf(note?.props.start) ?? dayOf(note?.created),
    tags: note?.tags ?? [],
    steps: picked ? [picked, ...steps.filter((t) => t !== picked)] : steps,
    next: picked ?? steps[0] ?? null,
    guessed: picked === undefined && steps.length > 0,
    recent,
    last: mine ?? recent[0] ?? null,
    fixed: parts.fixed?.get(s.folder) ?? null,
    proposals: parts.proposals?.get(s.folder) ?? 0,
    standing: s.standing ?? null,
  };
  return { ...item, need: needOf(item, today, now, parts.waiting) };
}

const PRESSING: readonly NeedKind[] = ["overdue", "proposals", "soon", "late-steps", "no-step", "quiet"];
/** The projects that need a look, the most pressing first: all of them, for the count is what a click shows. */
export function needing(items: readonly ProjectItem[]): ProjectItem[] {
  return items.filter((i) => i.need).sort((a, b) => PRESSING.indexOf(a.need!.kind) - PRESSING.indexOf(b.need!.kind) || (a.due ?? "9").localeCompare(b.due ?? "9") || a.title.localeCompare(b.title));
}
