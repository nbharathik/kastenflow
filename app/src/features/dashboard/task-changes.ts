// Ticking, dating and setting a status on everything picked in a task list: one
// change of the vault with one notice and one Undo. It shows at once and is
// written after; if one of them cannot be changed none is, and all are shown
// as they were.

import { dateOf, dayFrom, dayOf, daysBetween, movedValue, nearDay } from "../../lib/dates";
import { isDoneIn } from "../../lib/done";
import { withoutDay } from "../../lib/repeat";
import type { NoteFile, NoteMeta, PageChange, TagSchema, TodoChange, VaultClient } from "../../lib/vault/types";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { schemaOf } from "../panel/properties/schemas";
import { useTags } from "../tags/store";
import { taskProps } from "../tasks/task-props";
import { titleOf } from "../workspace/names";
import { flushPath, reloadOpenPage } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { undoCommitted, type Say, type UndoAction } from "../workspace/undo";
import { undoMany } from "../workspace/undo-many";
import { placeOf, useTaskRows, type ListedTask } from "./task-rows";
import { inTurn } from "./todo-actions";

/** What is picked: to-dos, and pages that are tasks themselves (`#task`). */
export interface TaskPick {
  todos: readonly ListedTask[];
  pages: readonly NoteMeta[];
}

/** What becomes of what is picked. Made anew each time, so that doing it again looks at things as they are then. */
interface Plan {
  todos: readonly ListedTask[];
  /** What each of `todos` gets. */
  change: Pick<TodoChange, "done" | "day">;
  pages: readonly { meta: NoteMeta; props: Record<string, unknown> }[];
  /** What is said once it is done, about `what`: "3 to-dos" or the name of one. */
  said: (what: string) => string;
}

/** A page as the change left it, with what it had before. */
interface Changed {
  after: NoteFile;
  body: string | null;
  props: Record<string, unknown> | null;
}

const CHANGED = "A to-do changed meanwhile, so nothing was changed. Try again";
const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Ticks (or unticks) all of them as one change with one Undo. */
export async function tickTasks(pick: TaskPick, done: boolean): Promise<boolean> {
  // Only a page needs to know the statuses, and the window mostly has them: a tick shows at once.
  if (pick.pages.length > 0 && !useTags.getState().schemas) await useTags.getState().load();
  const schema = schemaOf(useTags.getState().schemas, "task");
  const props = done ? { status: finishedStatus(schema) } : taskProps(schema);
  return run(() => ({
    todos: pick.todos.filter((row) => row.done !== done),
    change: { done },
    pages: now(pick.pages)
      .filter((meta) => isDoneIn(meta.props) !== done)
      .map((meta) => ({ meta, props: withBox(meta, props, done) })),
    said: (what) => `${done ? "Ticked" : "Unticked"} ${what}`,
  }));
}

/** Gives all of them a day, or takes it away. */
export function dayTasks(pick: TaskPick, day: string | null): Promise<boolean> {
  return run(() => ({
    todos: pick.todos.filter((row) => row.due !== day),
    change: { day },
    pages: now(pick.pages)
      .filter(({ props }) => (day === null ? (props.due ?? null) !== null : dayOf(props.due) !== day))
      .map((meta) => ({ meta, props: { due: day === null ? null : movedValue(meta.props.due, day) } })),
    said: (what) => (day === null ? `Took the day off ${what}` : `Moved ${what} to ${dayName(day)}`),
  }));
}

/** Sets a status on task pages, and ticks the to-dos when the status is a finished one (unticks otherwise). */
export function statusTasks(pick: TaskPick, status: string, finished: boolean): Promise<boolean> {
  return run(() => ({
    todos: pick.todos.filter((row) => row.done !== finished),
    change: { done: finished },
    pages: now(pick.pages)
      .filter((meta) => meta.props.status !== status)
      .map((meta) => ({ meta, props: withBox(meta, { status }, finished) })),
    said: (what) => `Marked ${what} as ${status}`,
  }));
}

/** The pages as the window has them now. */
const now = (pages: readonly NoteMeta[]): NoteMeta[] => pages.map((page) => noteAt(useWorkspace.getState().notes, page.path) ?? page);

/** A page that is unfinished again is not kept finished by a `done` box of its own. */
const withBox = (meta: NoteMeta, props: Record<string, unknown>, done: boolean) => (!done && isDoneIn({ done: meta.props.done }) ? { ...props, done: false } : props);

/** The status of a finished task: the one the lists read as done, else the last on offer. */
function finishedStatus(schema: TagSchema | undefined): string {
  const options = schema?.properties.find((p) => p.key === "status")?.options ?? [];
  return options.find((status) => isDoneIn({ status })) ?? options.at(-1) ?? "Done";
}

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: "long" });

/** A day inside a sentence: "today", "Friday", "Oct 2". */
function dayName(day: string): string {
  const today = dayFrom();
  const ahead = daysBetween(today, day);
  if (ahead > 1 && ahead < 7) return WEEKDAY.format(dateOf(day));
  return Math.abs(ahead) <= 1 ? nearDay(day, today).toLowerCase() : nearDay(day, today);
}

/** Shows the pages with their new properties; gives back how to show them as they were, where nothing else came since. */
function showPages(pages: Plan["pages"]): () => void {
  const { noteChanged } = useWorkspace.getState();
  const shown = pages.map(({ meta, props }) => ({ was: meta, is: { ...meta, props: Object.fromEntries(Object.entries({ ...meta.props, ...props }).filter(([, value]) => value !== null)) } }));
  for (const { is } of shown) noteChanged(is);
  return () => {
    for (const { was, is } of shown) if (noteAt(useWorkspace.getState().notes, is.path) === is) noteChanged(was);
  };
}

/** Each to-do as it stands on its page now, and the pages as they are; null when one is not there any more, or nobody can tell which it is. */
async function found(client: VaultClient, { todos, change }: Plan): Promise<{ todos: TodoChange[]; pages: Map<string, NoteFile> } | null> {
  const pages = new Map<string, NoteFile>();
  const out: TodoChange[] = [];
  for (const path of new Set(todos.map((row) => row.path))) {
    const { note, tasks } = await client.noteTasks(path);
    pages.set(note.meta.path, note);
    const lines = new Set<number>();
    for (const row of todos) {
      if (row.path !== path) continue;
      const task = placeOf(tasks, row);
      if (!task || lines.has(task.line)) return null;
      lines.add(task.line);
      out.push({ path: note.meta.path, base: note.hash, line: task.line, ...change });
    }
  }
  return { todos: out, pages };
}

/** Does what `planOf` says, with one notice and one Undo. False when it was refused, which has been said. */
async function run(planOf: () => Plan, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const { client, noteChanged } = useWorkspace.getState();
  if (!client) return false;
  const plan = planOf();
  const count = plan.todos.length + plan.pages.length;
  // All of them are so already.
  if (count === 0) return true;
  const paths = [...new Set([...plan.todos, ...plan.pages.map((page) => page.meta)].map((one) => one.path))];
  // After a tick the lists stand still for a moment, as they do for one.
  const written = useTaskRows.getState().expectAll(plan.todos, plan.change.day, plan.change.done !== undefined);
  const putBack = showPages(plan.pages);
  return inTurn(paths, async () => {
    try {
      await flushPath(...paths);
      const place = await found(client, plan);
      if (!place) {
        putBack();
        say(CHANGED, "failed");
        return false;
      }
      const pages: PageChange[] = plan.pages.map(({ meta, props }) => ({ path: meta.path, props }));
      const { notes, next, commit } = await client.changeTasks(place.todos, pages);
      for (const note of notes) noteChanged(note.meta);
      const undo = commit ? undoCommit(commit, paths) : undoEach(changedPages(notes, place.pages, plan.pages));
      const what = count > 1 ? `${count} to-dos` : `“${plan.todos[0] ? withoutDay(plan.todos[0].text) : titleOf(plan.pages[0]!.meta)}”`;
      // One that repeats: its next one is on a day the list may not show.
      const back = count === 1 && next[0] ? `, back ${dayName(next[0].due)}` : "";
      say(`${plan.said(what)}${back}`, { label: "Undo", run: (told) => inTurn(paths, async () => undo(told)), again: (told) => run(planOf, told) });
      return true;
    } catch (err) {
      putBack();
      say(message(err), "failed");
      return false;
    } finally {
      written();
    }
  });
}

/** Takes the one commit back, and shows the open pages as they are again. */
function undoCommit(commit: string, paths: readonly string[]): UndoAction["run"] {
  return undoCommitted(commit, {
    then: async () => {
      await useWorkspace.getState().refresh();
      for (const path of paths) reloadOpenPage(path);
    },
  })!.run;
}

const changedPages = (notes: readonly NoteFile[], read: ReadonlyMap<string, NoteFile>, pages: Plan["pages"]): Changed[] =>
  notes.map((after) => {
    const { path } = after.meta;
    const before = read.get(path);
    const page = pages.find(({ meta }) => meta.path === path);
    return {
      after,
      body: before ? splitFrontmatter(before.text).body : null,
      props: page ? Object.fromEntries(Object.keys(page.props).map((key) => [key, page.meta.props[key] ?? null])) : null,
    };
  });

/** Without a commit (no history, or the browser preview): each page gets back what it had, while it is as it was left. */
const undoEach = (pages: readonly Changed[]): UndoAction["run"] =>
  undoMany(pages, {
    name: ({ after }) => titleOf(after.meta),
    did: "put back",
    gone: "was changed since",
    back: async ({ after, body, props }) => {
      const { client, noteChanged } = useWorkspace.getState();
      const { path } = after.meta;
      if (!client) return false;
      await flushPath(path);
      if ((await client.read(path)).hash !== after.hash) return false;
      if (body !== null) {
        const saved = await client.saveBody(path, body, after.hash);
        noteChanged(saved.note.meta);
        if (saved.status === "conflict") return false;
      }
      if (props) noteChanged((await client.updateProps(path, props)).meta);
      reloadOpenPage(path);
      return true;
    },
  });
