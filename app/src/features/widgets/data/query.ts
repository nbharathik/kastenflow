// The question a list, a number, a chart or a table asks: which to-dos or
// pages fit it. Pure: it looks only at the notes and to-dos the window
// already holds, by the same rules as the Tasks view and the tag databases.

import { dayOf, isDay, momentOf } from "../../../lib/dates";
import { daySpan, dayWordOf, inSpan, type DaySpan } from "../../../lib/day-words";
import type { NoteMeta, TaskRow, ViewFilter } from "../../../lib/vault/types";
import { byUrgency, type ListedTask } from "../../dashboard/task-rows";
import { applyView, BUILT_IN, passes, ROW_LABELS, valueOf } from "../../tags/model";
import { ALL_TASKS, filterTasks, type DueFilter, type StatusFilter } from "../../tasks/filters";
import { titleOf } from "../../workspace/names";
import { all, num, one, pick } from "../model/table";
import type { Part } from "../model/types";
import { numberIn } from "./numbers";
import { projectNamed } from "./progress";

/** One `where` line, read. */
export interface Test {
  key: string;
  op: ViewFilter["op"];
  value: string;
}

export interface Question {
  show: "tasks" | "pages";
  state: StatusFilter;
  /** The words of `when`: "this week", "any". */
  when: string;
  tag: string | null;
  /** A project as it was asked for: its folder or its title. */
  project: string | null;
  /** The page asked for: its path when it is this one, else its title. */
  page: { path: string } | { title: string } | null;
  where: readonly Test[];
  sort: string | null;
  order: "up" | "down" | null;
  /** Why it cannot be asked here, in one line. */
  problem: string | null;
}

/** Where the widget stands. */
export interface Here {
  path: string | null;
  project: string | null;
  title: string | null;
}

const lower = (text: string) => text.trim().toLowerCase();
const isThis = (text: string) => lower(text) === "this";

const OPS: Readonly<Record<string, ViewFilter["op"]>> = { "=": "is", "!=": "is_not", "<": "lt", "<=": "lte", ">": "gt", ">=": "gte" };

/** `status = Doing`; null for a line that is no test. Without a value it asks for what has none (or, with `!=`, has one). */
export function testOf(line: string): Test | null {
  const match = /^(.*?)\s*(!=|<=|>=|=|<|>)\s*(.*)$/s.exec(line.trim());
  const key = match?.[1]?.trim();
  if (!match || !key) return null;
  const value = match[3]!.trim();
  const op = OPS[match[2]!]!;
  if (value) return { key, op, value };
  return op === "is" ? { key, op: "empty", value } : op === "is_not" ? { key, op: "not_empty", value } : null;
}

/** Whether a part with no rows of its own asks the vault. */
export const asks = (part: Part): boolean => part.settings.some((s) => ["show", "state", "when", "tag", "project", "page", "where", "by"].includes(s.key));

export function questionOf(part: Part, here: Here): Question {
  const show = pick(part, "show") === "pages" ? "pages" : "tasks";
  const order = pick(part, "order");
  const project = one(part, "project")?.trim() || null;
  const page = one(part, "page")?.trim() || null;
  const lines = all(part, "where").filter((line) => line.trim() !== "");
  const where = lines.map(testOf);
  const wrong = where.indexOf(null);
  const problem =
    project && isThis(project) && !here.project
      ? "This page is in no project"
      : page && isThis(page) && !here.path
        ? "This works once it is in a page"
        : wrong >= 0
          ? `“${lines[wrong]}” is no test; write it like “status = Doing”`
          : null;
  return {
    show,
    state: (pick(part, "state") as StatusFilter | undefined) ?? "open",
    when: pick(part, "when") ?? "any",
    tag: one(part, "tag")?.trim().replace(/^#+/, "").replace(/\/+$/, "") || null,
    project: project && isThis(project) ? here.project : project,
    page: !page ? null : isThis(page) ? { path: here.path ?? "" } : { title: page },
    where: where.filter((test): test is Test => test !== null),
    sort: one(part, "sort")?.trim() || null,
    order: order === "up" || order === "down" ? order : null,
    problem,
  };
}

/** The most rows a part shows. */
export const limitOf = (part: Part): number => Math.min(100, Math.max(1, Math.round(num(part, "limit") ?? 10)));

/** The days a question spans; null when it is not about days. */
export function spanOf(q: Question, today: string, weekStart: number): DaySpan | null {
  const word = dayWordOf(q.when);
  return word ? daySpan(word, today, weekStart) : null;
}

/** Templates are no pages a person looks for, and the trash holds what is gone. */
const counts = (note: NoteMeta) => note.kind !== "template" && !/^(templates|\.?trash)\//i.test(note.path);

const hasTag = (note: NoteMeta, tag: string) => note.tags.some((t) => lower(t) === lower(tag) || lower(t).startsWith(`${lower(tag)}/`));

const isPage = (note: NoteMeta, page: NonNullable<Question["page"]>) =>
  "path" in page ? note.path === page.path : [note.title, titleOf(note), note.path].some((name) => lower(name) === lower(page.title));

/** The key a property or a field of every note is kept under, whatever its capitals. */
export function keyIn(notes: readonly NoteMeta[], name: string): string {
  const wanted = lower(name);
  for (const note of notes) for (const key in note.props) if (lower(key) === wanted) return key;
  return wanted in BUILT_IN || wanted in ROW_LABELS ? wanted : name;
}

const YES = /^(yes|true|done)$/i;
const NO = /^(no|false)$/i;

/** A `where` line as a test of one note. */
function testFor(test: Test, notes: readonly NoteMeta[], today: string, weekStart: number): (note: NoteMeta) => boolean {
  // Two pages may write the same key with other capitals.
  const keyOf = (note: NoteMeta) => keyIn([note], test.key);
  // A box that was never ticked has no value, and is not ticked all the same.
  if ((test.op === "is" || test.op === "is_not") && (YES.test(test.value) || NO.test(test.value)) && notes.some((n) => typeof n.props[keyOf(n)] === "boolean")) {
    const wanted = YES.test(test.value) === (test.op === "is");
    return (note) => [true, "true"].includes(note.props[keyOf(note)] as string | boolean) === wanted;
  }
  const now = () => ({ today, weekStart });
  const ask = (op: ViewFilter["op"], value: unknown) => (note: NoteMeta) => passes(note, { key: keyOf(note), op, value }, undefined, now);
  if (test.op === "empty" || test.op === "not_empty" || test.op === "is" || test.op === "is_not") return ask(test.op, test.value);
  if (isDay(test.value) || dayWordOf(test.value)) {
    // The first and last day of a word such as "this week" belong to "up to" and "from".
    const [beyond, has] = [ask(test.op === "lt" || test.op === "gte" ? "before" : "after", test.value), ask("not_empty", null)];
    return test.op === "lt" || test.op === "gt" ? beyond : (note) => has(note) && dayOf(valueOf(note, keyOf(note))) !== null && !beyond(note);
  }
  const number = numberIn(test.value);
  return number === null ? () => false : ask(test.op, number);
}

/** The pages in the places a question names, before its days are looked at. */
function placed(q: Question, notes: readonly NoteMeta[], today: string, weekStart: number): NoteMeta[] {
  if (q.problem) return [];
  const folder = q.project === null ? null : projectNamed(notes, q.project, null);
  if (q.project !== null && folder === null) return [];
  const open = notes.filter(counts);
  const tests = q.where.map((test) => testFor(test, open, today, weekStart));
  return open.filter((n) => (folder === null || n.project === folder) && (!q.tag || hasTag(n, q.tag)) && (!q.page || isPage(n, q.page)) && tests.every((ok) => ok(n)));
}

/** The to-dos that fit, in order: overdue first, then by day, unless `sort` says otherwise. */
export function tasksFor(q: Question, rows: readonly TaskRow[], notes: readonly NoteMeta[], today: string, weekStart = 1): ListedTask[] {
  const pages = new Map(placed(q, notes, today, weekStart).map((n) => [n.path, n]));
  const due: DueFilter = q.when === "no day" ? "none" : (dayWordOf(q.when) ?? "any");
  const found = filterTasks(rows.filter((r) => pages.has(r.path)), { ...ALL_TASKS, status: q.state, due }, today, weekStart) as ListedTask[];
  const sort = lower(q.sort ?? "day");
  if (sort === "day" || sort === "due") {
    found.sort(byUrgency);
    return q.order === "down" ? turned(found, (r) => r.due !== null) : found;
  }
  if (sort === "title") return found.sort((a, b) => (q.order === "down" ? -1 : 1) * a.text.localeCompare(b.text, undefined, { numeric: true }));
  // In the order of their pages; those of one page stay together, by day.
  const place = new Map(sorted(q, [...pages.values()]).map((n, i) => [n.path, i]));
  return found.sort((a, b) => place.get(a.path)! - place.get(b.path)! || byUrgency(a, b));
}

/** The other way round, with those that have nothing to go by still last. */
const turned = <T>(list: readonly T[], has: (item: T) => boolean): T[] => [...list.filter(has).reverse(), ...list.filter((item) => !has(item))];

/** The day a page was last changed. */
export const changedOn = (note: NoteMeta): string | null => dayOf(note.updated) ?? dayOf(note.modified);

function sorted(q: Question, notes: readonly NoteMeta[]): NoteMeta[] {
  const name = lower(q.sort ?? "updated");
  if (name === "updated" || name === "day" || name === "modified") {
    const at = new Map(notes.map((n) => [n, momentOf(n.updated) ?? n.modified]));
    return [...notes].sort((a, b) => (q.order === "up" ? 1 : -1) * (at.get(a)! - at.get(b)!) || a.path.localeCompare(b.path));
  }
  const dir = (q.order ?? (name === "created" ? "down" : "up")) === "down" ? "desc" : "asc";
  return applyView(notes, { name: "", type: "table", sort: [{ key: keyIn(notes, q.sort!), dir }] }, null);
}

/** The pages that fit, the one changed last first unless `sort` says otherwise. */
export function pagesFor(q: Question, notes: readonly NoteMeta[], today: string, weekStart = 1): NoteMeta[] {
  // Every page was changed some day, and none is overdue by it.
  if (q.when === "no day" || q.when === "overdue") return [];
  const span = spanOf(q, today, weekStart);
  // A project's own page is the project, not a page in it.
  const found = placed(q, notes, today, weekStart).filter((n) => q.project === null || q.page !== null || n.kind !== "project");
  const fit = (day: string | null) => !span || (day !== null && inSpan(day, span));
  return sorted(q, found.filter((n) => fit(changedOn(n))));
}

/** Why a question finds nothing it could: a project or page that is not there. Null when all of it is there. */
export function missing(q: Question, notes: readonly NoteMeta[]): string | null {
  if (q.problem) return q.problem;
  if (q.project !== null && projectNamed(notes, q.project, null) === null) return `There is no project called “${q.project}”`;
  const { page } = q;
  if (page && "title" in page && !notes.some((n) => counts(n) && isPage(n, page))) return `There is no page called “${page.title}”`;
  return null;
}

/** The one line in place of an empty list, made from what was asked. */
export function nothing(q: Question): string {
  const when = q.when === "any" ? "" : ` ${q.when}`;
  const about = q.tag ? ` with #${q.tag}` : "";
  if (q.show === "pages") {
    if (q.when === "no day" || q.when === "overdue") return "Pages go by the day they last changed; choose other days";
    return `No pages${about}${when ? ` changed${when.startsWith(" last") ? ` in the${when}` : when}` : ""}`;
  }
  if (q.state === "done") return q.when === "no day" ? "Nothing done without a day" : `Nothing done${when ? ` that was due${when}` : " yet"}`;
  if (q.when === "any") return q.state === "all" ? "No tasks here yet" : "No open tasks";
  if (q.when === "overdue") return "Nothing overdue";
  if (q.when === "no day") return "No tasks without a day";
  return `Nothing due${/^ (next|last)/.test(when) ? ` in the${when}` : when}`;
}
