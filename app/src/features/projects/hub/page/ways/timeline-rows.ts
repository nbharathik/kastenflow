// What the timeline of projects works out before it draws: which days a
// project's bar runs between, which properties a drag of it writes, the days
// the grid covers and the marks along a row. Pure, unit tested; the scale
// itself is the one of the timeline view (tags/views/timeline/layout.ts).

import { addDays, dayOf } from "../../../../../lib/dates";
import { isDoneIn } from "../../../../../lib/done";
import type { NoteMeta } from "../../../../../lib/vault/types";
import type { DateItem } from "../../../../calendar/dates";
import type { Pending } from "../../../../calendar/layout";
import type { MoveTarget } from "../../../../calendar/use-moves";
import { DAY_WIDTH, viewSpan, type Dates, type Grip, type Scale, type Span } from "../../../../tags/views/timeline/layout";
import { titleOf } from "../../../../workspace/names";
import { TASK_TAG } from "../../../tasks/model";
import { isActive, type ProjectItem } from "../item";

/** A project's row: where its bar runs, and what of it a person wrote. */
export interface TimelineRow {
  item: ProjectItem;
  /** The project page as it is this moment; null until the notes are read. */
  note: NoteMeta | null;
  start: string;
  /** The day it starts is written on its page; else it is the day the project was made. */
  ownStart: boolean;
  /** The last day of the bar as drawn: the deadline, or some way on where there is none. */
  end: string;
  due: string | null;
  dueKey: "due" | "end";
  late: boolean;
}

/** How far a bar with no deadline runs on past today. */
export const OPEN_DAYS = 21;

const startId = (folder: string) => `${folder}#start`;
const endId = (folder: string) => `${folder}#end`;

/** The row of a project. `note` is read afresh, so that a bar let go stays where it was dropped; `pending` are the days on their way to the page. */
export function rowOf(item: ProjectItem, note: NoteMeta | null, pending: Pending, today: string): TimelineRow {
  const props = note?.props;
  const written = dayOf(props?.start);
  const dueDay = dayOf(props?.due);
  const endDay = dayOf(props?.end);
  const both = pending.get(item.folder);
  const own = both?.[0] ?? pending.get(startId(item.folder))?.[0] ?? written;
  const due = both?.[1] ?? pending.get(endId(item.folder))?.[0] ?? dueDay ?? endDay;
  const from = own ?? dayOf(note?.created) ?? item.start ?? today;
  // A deadline before the day the project was made here says when it began at the latest.
  const start = own === null && due !== null && from > due ? due : from;
  const open = addDays(start > today ? start : today, OPEN_DAYS);
  return {
    item,
    note,
    start,
    ownStart: own !== null,
    end: due ?? open,
    due,
    dueKey: dueDay === null && endDay !== null ? "end" : "due",
    late: due !== null && due < today && isActive(item.s),
  };
}

/** What dragging the bar by `grip` writes. The day a project was made is a fact: carried by its body, such a bar moves
 * its deadline only. Null where there is nothing to move. */
export function targetOf(row: TimelineRow, grip: Grip): MoveTarget | null {
  const { note, item, start, end, due, dueKey, ownStart } = row;
  if (!note) return null;
  const target = (id: string, keys: string[], days: string[]): MoveTarget => ({ id, path: note.path, note, keys, days });
  if (ownStart && due !== null) return target(item.folder, ["start", dueKey], [start, due]);
  if (grip === "start") return target(startId(item.folder), ["start"], [start]);
  if (grip === "end") return target(endId(item.folder), [dueKey], [end]);
  if (due !== null) return target(endId(item.folder), [dueKey], [due]);
  return ownStart ? target(startId(item.folder), ["start"], [start]) : null;
}

/** The edge a drag by `grip` really carries: see `targetOf`. */
export const gripOf = (row: TimelineRow, grip: Grip): Grip => (grip !== "move" || (row.ownStart && row.due !== null) ? grip : row.due !== null ? "end" : "start");

/** The days of a target, once the bar runs `to`. */
export function daysOf(target: MoveTarget, to: Dates): string[] {
  return target.keys.map((key) => (key === "start" ? to.start : to.end!));
}

/** How far back and on the grid goes at most: a project of ten years would make it miles wide. */
const REACH: Record<Scale, number> = { week: 400, month: 1500, quarter: 4000 };

/** The days the grid covers. */
export function spanOf(rows: readonly TimelineRow[], marks: ReadonlyMap<string, readonly Mark[]>, today: string, scale: Scale): Span {
  const low = addDays(today, -REACH[scale]);
  const high = addDays(today, REACH[scale]);
  let first = today;
  let last = today;
  const see = (day: string) => {
    if (day < first) first = day < low ? low : day;
    if (day > last) last = day > high ? high : day;
  };
  for (const row of rows) {
    see(row.start);
    see(row.end);
    for (const mark of marks.get(row.item.folder) ?? []) see(mark.day);
  }
  return viewSpan([first, last], today, scale);
}

/** One dated thing in a project. */
export interface Dated {
  /** Unique in its row. */
  id: string;
  path: string;
  /** For a to-do on a page: its line. */
  line?: number;
  title: string;
  day: string;
  /** What the day is, when it is not simply the day it is due: "starts". */
  what: string | null;
  todo: boolean;
}

/** The dated things of one day (of several, where they would lie on each other), as one mark. */
export interface Mark {
  day: string;
  things: Dated[];
}

const WHAT: Record<string, string> = { start: "starts", end: "ends" };

/** Each project's dated to-dos that are open, and its dated pages, by day. */
export function datedOf(items: readonly ProjectItem[], pages: readonly DateItem[]): Map<string, Dated[]> {
  const out = new Map<string, Dated[]>(items.map((i) => [i.folder, []]));
  for (const item of items)
    for (const step of item.steps) if (step.due) out.get(item.folder)!.push({ id: step.id, path: step.path, line: step.line?.line, title: step.title, day: step.due, what: null, todo: true });
  for (const { note, key, day } of pages) {
    const list = note.project ? out.get(note.project) : undefined;
    // The project's own days are its bar; a task page is among the steps.
    if (!list || note.kind === "project" || isDoneIn(note.props) || note.tags.some((t) => t.toLowerCase() === TASK_TAG)) continue;
    list.push({ id: `${note.path}#${key}`, path: note.path, title: titleOf(note), day, what: WHAT[key.toLowerCase()] ?? null, todo: false });
  }
  for (const list of out.values()) list.sort((a, b) => a.day.localeCompare(b.day) || a.title.localeCompare(b.title));
  return out;
}

/** The room a mark needs to be hit. */
const MARK_ROOM = 14;

/** The marks of a row: things so close that their marks would touch share one, at the first one's day. */
export function marksOf(things: readonly Dated[], scale: Scale): Mark[] {
  const near = Math.max(0, Math.ceil(MARK_ROOM / DAY_WIDTH[scale]) - 1);
  const out: Mark[] = [];
  let until = "";
  for (const thing of things) {
    const last = out[out.length - 1];
    if (last && thing.day <= until) last.things.push(thing);
    else {
      out.push({ day: thing.day, things: [thing] });
      until = addDays(thing.day, near);
    }
  }
  return out;
}
