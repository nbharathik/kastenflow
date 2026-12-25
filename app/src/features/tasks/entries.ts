// What the Tasks view lists: the to-dos written in pages, and the pages that
// are tasks themselves (tagged #task), as one kind of line. Pure.

import { dayOf } from "../../lib/dates";
import { isDoneIn } from "../../lib/done";
import { withoutDay } from "../../lib/repeat";
import type { NoteMeta, TagSchema, TaskRow } from "../../lib/vault/types";
import type { Status } from "../../ui/StatusMark";
import { listedDone, type ListedTask } from "../dashboard/task-rows";
import { iconOf, titleOf } from "../workspace/names";

export const TASK_TAG = "task";

export interface TaskEntry {
  /** Its own in the list, and the same while its page changes round it. */
  id: string;
  /** What is to be done, without the day. */
  name: string;
  /** The page it is written in; for a task page, that page. */
  path: string;
  /** That page's name and icon. */
  page: string;
  icon: string;
  /** Where it lives, as `whereOf` names places. */
  where: string;
  due: string | null;
  at: string | null;
  status: Status;
  /** Whether the lists show it among what is done: one ticked a moment ago keeps its place. */
  done: boolean;
  /** A to-do in a page, or else the task page. */
  row: ListedTask | null;
  note: NoteMeta | null;
}

/** Where a to-do lives, as `TaskFilter.where` names places. */
export function whereOf(path: string): string {
  const project = /^projects\/([^/]+)\//.exec(path)?.[1];
  if (project) return `project:${project}`;
  return path.startsWith("journal/") ? "journal" : "other";
}

const WORDS: readonly [Status, readonly string[]][] = [
  ["done", ["done", "complete", "completed", "finished"]],
  ["doing", ["doing", "in progress", "started", "active", "in review", "review"]],
  ["dropped", ["dropped", "cancelled", "canceled", "won't do"]],
  ["someday", ["someday", "backlog", "later", "maybe", "not planned"]],
];

/** What a status a person wrote means; one without a known word is still to do. */
export function statusOf(value: unknown): Status {
  const word = typeof value === "string" ? value.trim().toLowerCase() : "";
  return WORDS.find(([, words]) => words.includes(word))?.[0] ?? "todo";
}

/** Whether nothing more is to be done: finished, or dropped. */
export const isOver = (status: Status): boolean => status === "done" || status === "dropped";

/** The statuses a task page can have, as its tag has them. */
export function statusOptions(schema: TagSchema | null): string[] {
  const def = schema?.properties.find((p) => p.key === "status");
  return def?.type === "select" && def.options.length > 0 ? [...def.options] : ["Todo", "Doing", "Done"];
}

const isTask = (note: NoteMeta) => note.kind !== "template" && note.tags.some((t) => t.toLowerCase() === TASK_TAG);

/** Names without their day, by the words they came from: reading ten thousand anew at each tick would be felt. */
const names = new Map<string, string>();
const NAMES_KEPT = 30_000;
function nameOf(row: TaskRow): string {
  if (!row.due) return row.text;
  let name = names.get(row.text);
  if (name === undefined) {
    if (names.size > NAMES_KEPT) names.clear();
    name = withoutDay(row.text);
    // A link to a day, `[[2026-10-02]]`, is a day as well; its date stands at the right.
    if (name.endsWith(` ${row.due}`)) name = name.slice(0, -row.due.length).trimEnd() || name;
    names.set(row.text, name);
  }
  return name;
}

const same = (a: TaskEntry, b: TaskEntry) => (Object.keys(b) as (keyof TaskEntry)[]).every((key) => key === "row" || Object.is(a[key], b[key])) && a.row?.line === b.row?.line && a.row?.text === b.row?.text && a.row?.done === b.row?.done;

/** The entries, in the order the vault names the to-dos, the task pages after
 * them. One that is as it was in `before` is the same object, so its line is
 * not drawn again. */
export function entriesOf(rows: readonly ListedTask[], notes: readonly NoteMeta[], before: ReadonlyMap<string, TaskEntry> = new Map()): TaskEntry[] {
  const out: TaskEntry[] = [];
  const seen = new Map<string, number>();
  const add = (entry: TaskEntry) => {
    const was = before.get(entry.id);
    out.push(was && same(was, entry) ? was : entry);
  };
  for (const row of rows) {
    if (row.path.startsWith("templates/")) continue;
    const name = nameOf(row);
    const words = `${row.path}\n${name}`;
    const n = seen.get(words) ?? 0;
    seen.set(words, n + 1);
    add({ id: `t:${words}\n${n}`, name, path: row.path, page: row.title, icon: row.icon ?? "", where: whereOf(row.path), due: row.due, at: row.at ?? null, status: row.done ? "done" : "todo", done: listedDone(row), row, note: null });
  }
  for (const note of notes) {
    if (!isTask(note)) continue;
    const status = isDoneIn(note.props) ? "done" : statusOf(note.props.status);
    const title = titleOf(note);
    add({ id: `p:${note.path}`, name: title, path: note.path, page: title, icon: iconOf(note), where: whereOf(note.path), due: dayOf(note.props.due), at: null, status, done: isOver(status), row: null, note });
  }
  return out;
}

/** The entries as last listed, by id. */
let listed: ReadonlyMap<string, TaskEntry> = new Map();

/** `entriesOf`, going on from the last ones. */
export function listEntries(rows: readonly ListedTask[], notes: readonly NoteMeta[]): TaskEntry[] {
  const entries = entriesOf(rows, notes, listed);
  listed = new Map(entries.map((entry) => [entry.id, entry]));
  return entries;
}
