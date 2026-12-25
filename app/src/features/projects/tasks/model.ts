// What a project's Tasks tab lists: its pages tagged `#task` and the to-do
// lines of its pages as one kind of thing, in groups by status, day or page.
// Pure functions, unit tested.

import { addDays, dayOf } from "../../../lib/dates";
import { isDoneIn } from "../../../lib/done";
import { withoutDay } from "../../../lib/repeat";
import type { NoteMeta, TagSchema } from "../../../lib/vault/types";
import { STATUS_NAMES, type Status } from "../../../ui/StatusMark";
import { listedDone, rowKeys, type ListedTask } from "../../dashboard/task-rows";
import { titleOf } from "../../workspace/names";

export const TASK_TAG = "task";

/** What a row is: a task page, or a to-do line on a page. */
export interface TaskItem {
  id: string;
  title: string;
  /** What its mark shows. */
  status: Status;
  /** The status it is listed under: a to-do ticked a moment ago keeps its place. */
  filed: Status;
  due: string | null;
  at: string | null;
  /** The page it is, or stands on. */
  path: string;
  /** The page it stands on; null for a page of its own. */
  from: string | null;
  /** A task page's first other tag. */
  tag: string | null;
  note?: NoteMeta;
  line?: ListedTask;
}

export type Grouping = "status" | "day" | "page";
export const GROUPINGS: readonly { value: Grouping; label: string }[] = [
  { value: "status", label: "Status" },
  { value: "day", label: "Day" },
  { value: "page", label: "Page" },
];

const MEANS: readonly [Status, RegExp][] = [
  ["done", /^(done|completed?|finished|closed)$/i],
  ["doing", /^(doing|in[ -]?progress|started|active|now|(in[ -]?)?review(ing)?)$/i],
  ["dropped", /^(dropped|cancell?ed|won.?t do|abandoned)$/i],
  ["someday", /^(someday|later|maybe|backlog|ideas?|not planned)$/i],
];

/** The mark for a status as a person wrote it; one with no meaning known here is to do. */
export const meaningOf = (value: unknown): Status => (typeof value === "string" ? (MEANS.find(([, words]) => words.test(value.trim()))?.[0] ?? "todo") : "todo");

/** What is written for a status where the task tag has no choices of its own. */
const WORDS: Record<Status, string> = { someday: "Someday", todo: "Todo", doing: "Doing", done: "Done", dropped: "Dropped" };

export interface TaskKeys {
  /** The property that holds the status, and what is written for each one that can be picked. */
  status: string;
  words: Partial<Record<Status, string>>;
  /** The property that holds the day. */
  due: string;
}

/** Which properties of the task tag hold the status and the day. */
export function taskKeys(schema: TagSchema | null): TaskKeys {
  const props = schema?.properties ?? [];
  const selects = props.filter((p) => p.type === "select");
  const status = selects.find((p) => p.key.toLowerCase() === "status") ?? selects.find((p) => p.options.some((o) => meaningOf(o) === "done"));
  const dates = props.filter((p) => p.type === "date");
  const due = dates.find((p) => /^(due|deadline)$/i.test(p.key)) ?? dates[0];
  const words: TaskKeys["words"] = {};
  if (status?.options.length) for (const option of status.options) words[meaningOf(option)] ??= option;
  else for (const s of ["todo", "doing", "done"] as const) words[s] = WORDS[s];
  return { status: status?.key ?? "status", words, due: due?.key ?? "due" };
}

export function noteItem(note: NoteMeta, keys: TaskKeys): TaskItem {
  const status = isDoneIn(note.props) ? "done" : meaningOf(note.props[keys.status]);
  return { id: note.path, title: titleOf(note), status, filed: status, due: dayOf(note.props[keys.due]), at: null, path: note.path, from: null, tag: note.tags.find((t) => t.toLowerCase() !== TASK_TAG) ?? null, note };
}

/** The to-do lines as items, each named by its page and words: it stays the same row while its page changes. */
export function lineItems(lines: readonly ListedTask[]): TaskItem[] {
  const ids = rowKeys(lines);
  return lines.map((line) => ({
    id: `line:${ids.get(line)}`,
    title: line.due ? withoutDay(line.text) : line.text,
    status: line.done ? "done" : "todo",
    filed: listedDone(line) ? "done" : "todo",
    due: line.due,
    at: line.at ?? null,
    path: line.path,
    from: line.title,
    tag: null,
    line,
  }));
}

/** The items whose title, page or tag holds every word typed. */
export function findItems(items: readonly TaskItem[], text: string): TaskItem[] {
  const words = text.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  return items.filter((item) => {
    const hay = `${item.title}\n${item.from ?? ""}\n${item.note?.tags.join(" ") ?? ""}`.toLowerCase();
    return words.every((word) => hay.includes(word));
  });
}

/** What a new one typed in a group becomes. */
export type NewIn = { as: "line"; page: string; day: string | null } | { as: "page"; status: Status };

export interface ItemGroup {
  id: string;
  name: string;
  status?: Status;
  items: TaskItem[];
  /** Null where nothing is made: among what is done. */
  add: NewIn | null;
}

const collator = new Intl.Collator(undefined, { sensitivity: "base", numeric: true });

/** The soonest first, those without a day last, then by title. */
export function byDay(a: TaskItem, b: TaskItem): number {
  if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due < b.due ? -1 : 1;
  return (a.at ?? "").localeCompare(b.at ?? "") || collator.compare(a.title, b.title) || (a.id < b.id ? -1 : 1);
}

const ORDER: readonly Status[] = ["doing", "todo", "someday", "done", "dropped"];
const over = (item: TaskItem) => item.filed === "done" || item.filed === "dropped";

/** The groups in order. `home` is the project's page, where a new to-do goes. Those with nothing in them are left out, but for the one new ones go to. */
export function groupItems(items: readonly TaskItem[], by: Grouping, today: string, home: { path: string; title: string }): ItemGroup[] {
  const line = (page: string, day: string | null = null): NewIn => ({ as: "line", page, day });
  if (by === "status") {
    return ORDER.flatMap((status): ItemGroup[] => {
      const mine = items.filter((i) => i.filed === status);
      if (mine.length === 0 && status !== "todo") return [];
      const add: NewIn | null = status === "todo" ? line(home.path) : status === "done" || status === "dropped" ? null : { as: "page", status };
      return [{ id: `status:${status}`, name: STATUS_NAMES[status], status, items: mine.sort(byDay), add }];
    });
  }
  const open = items.filter((i) => !over(i)).sort(byDay);
  const done = items.filter(over).sort(byDay);
  const last: ItemGroup[] = done.length ? [{ id: "status:done", name: STATUS_NAMES.done, status: "done", items: done, add: null }] : [];
  if (by === "day") {
    const week = addDays(today, 7);
    const groups: ItemGroup[] = [
      { id: "day:late", name: "Late", items: open.filter((i) => i.due !== null && i.due < today), add: null },
      { id: "day:today", name: "Today", items: open.filter((i) => i.due === today), add: line(home.path, today) },
      { id: "day:week", name: "Next 7 days", items: open.filter((i) => i.due !== null && i.due > today && i.due <= week), add: null },
      { id: "day:later", name: "Later", items: open.filter((i) => i.due !== null && i.due > week), add: null },
      { id: "day:none", name: "No day", items: open.filter((i) => i.due === null), add: line(home.path) },
    ];
    return [...groups.filter((g) => g.items.length > 0 || g.id === "day:none"), ...last];
  }
  const pages = new Map<string, ItemGroup>([[home.path, { id: `page:${home.path}`, name: home.title, items: [], add: line(home.path) }]]);
  const own: ItemGroup = { id: "page:", name: "Task pages", items: [], add: { as: "page", status: "todo" } };
  for (const item of open) {
    if (item.from === null) {
      own.items.push(item);
      continue;
    }
    let group = pages.get(item.path);
    if (!group) pages.set(item.path, (group = { id: `page:${item.path}`, name: item.from, items: [], add: line(item.path) }));
    group.items.push(item);
  }
  const [first, ...rest] = [...pages.values()];
  return [first!, ...(own.items.length ? [own] : []), ...rest.sort((a, b) => collator.compare(a.name, b.name)), ...last];
}

/** How the list was left in this window, for each project. */
export interface TasksPrefs {
  by: Grouping;
  folded: string[];
}

export const TASKS_PREFS: TasksPrefs = { by: "status", folded: ["status:done", "status:dropped"] };

export function readPrefs(text: string | null): TasksPrefs {
  try {
    const saved = JSON.parse(text ?? "null") as Partial<TasksPrefs> | null;
    return {
      by: GROUPINGS.some((g) => g.value === saved?.by) ? saved!.by! : TASKS_PREFS.by,
      folded: Array.isArray(saved?.folded) ? saved.folded.filter((id): id is string => typeof id === "string") : TASKS_PREFS.folded,
    };
  } catch {
    return TASKS_PREFS;
  }
}
