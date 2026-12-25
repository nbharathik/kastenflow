// Ticking, dating and adding to-dos from a dashboard. Each is one core op on the
// note; a page open on it has its typing saved first and takes the change in
// after, so the editor never saves over it (as the right panel does).

import { loadReader } from "../../capture/reader";
import { dayFrom, shortDay } from "../../lib/dates";
import { rowName, withDay, withDayAndTime, withoutDay } from "../../lib/repeat";
import { appendTodos } from "../../lib/todo-section";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import type { NoteFile, TaskRow } from "../../lib/vault/types";
import { flushPath, takeIn, track } from "../workspace/page/open-page";
import { openAt } from "../workspace/page/jump";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace, type OpenHow } from "../workspace/store";
import { setTaskText, tasksIn, type Task } from "../workspace/tasks";
import { remember, type Say } from "../workspace/undo";
import { placeOf, useTaskRows } from "./task-rows";

export { hasHeading, TODO_HEADING } from "../../lib/todo-section";

/** Opens the page a to-do stands on, with its words marked. */
export function openTodo(row: TaskRow, how?: OpenHow): void {
  // The page draws its words without their marks: only the run before the first mark is sure to be found.
  const plain = rowName(row).split(/[[\]*_`~<>|\\]/)[0]!.trim();
  openAt(row.path, plain ? { find: [plain] } : {}, how);
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Takes in a write to a note: the list, and the pages open on it. */
function landed(note: NoteFile): void {
  useWorkspace.getState().noteChanged(note.meta);
  takeIn(note);
}

/** The last change waiting for each page. */
const turns = new Map<string, Promise<unknown>>();

/** Changes to the to-dos of one page come one after the other, each on what the one before it wrote; one to several pages
 * waits for its turn on all of them. The list is read again after the last. The app waits for them before it closes. */
export function inTurn<T>(on: string | readonly string[], change: () => Promise<T>): Promise<T> {
  const paths = typeof on === "string" ? [on] : on;
  const mine = track(Promise.all(paths.map((path) => turns.get(path))).then(change));
  const last = mine
    // Whoever asked for the change says why it failed; the next one goes on.
    .catch(() => {})
    .then(() => {
      const over = paths.filter((path) => turns.get(path) === last);
      if (over.length === 0) return;
      for (const path of over) turns.delete(path);
      return useTaskRows.getState().load();
    });
  for (const path of paths) turns.set(path, last);
  return mine;
}

const CHANGED = "That to-do changed meanwhile; open the page to tick it";
const MOVED = "That to-do changed meanwhile; open the page to change its day";
const CHANGED_SINCE = "That to-do changed meanwhile; open the page to take it away";

/** Ticks a to-do, or unticks it. No notice says so, as the box does; Ctrl+Z takes it back all the same. */
export async function tickTask(row: TaskRow): Promise<void> {
  const told = await flip(row, undefined, true);
  if (told === null) return;
  const { now, next } = told;
  remember(`${row.done ? "Unticked" : "Ticked"} “${rowName(row)}”`, { run: (say) => flip(now, say), again: (say) => flip({ ...now, done: row.done }, say) });
  // A to-do that repeats: its next one is in the list below, or on a day the list does not show.
  if (next) useWorkspace.getState().toast(`Comes back ${next === dayFrom(1) ? "tomorrow" : `on ${shortDay(next)}`}`);
}

/** Writes the other state of the to-do `row`, wherever it stands by now, and gives it back as it is then, with the day of
 * the next one when ticking wrote it; null when it changed meanwhile. `still` keeps the lists as they are for a moment. */
export function flip(row: TaskRow, say: Say = useWorkspace.getState().toast, still = false): Promise<{ now: TaskRow; next: string | null } | null> {
  const { client } = useWorkspace.getState();
  if (!client) return Promise.resolve(null);
  const written = useTaskRows.getState().expect(row, still);
  return inTurn(row.path, async () => {
    try {
      await flushPath(row.path);
      const fresh = await client.noteTasks(row.path);
      const task = placeOf(fresh.tasks, row);
      if (!task) {
        say(CHANGED, "failed");
        return null;
      }
      const { note, next } = await client.setTask(fresh.note.meta.path, task.line, !row.done, fresh.note.hash);
      landed(note);
      return { now: { ...row, line: task.line, done: !row.done }, next: next?.due ?? null };
    } catch (err) {
      say(message(err), "failed");
      return null;
    } finally {
      written();
    }
  });
}

/** Gives a to-do another day, or takes its day away; Ctrl+Z gives the old one back. Only the words of its day change. */
export async function setTaskDay(row: TaskRow, day: string | null): Promise<void> {
  const put = await writeDay(row, day);
  if (put) remember(`${day === null ? "Took the day off" : "Moved"} “${rowName(row)}”`, { run: put.back, again: put.again });
}

/** Writes the day, and the hour where `at` says one (null takes it away, without it the hour stays), and gives the ways back and
 * forth; null when nothing was changed. */
export async function writeDay(row: TaskRow, day: string | null, at?: string | null) {
  const changed = await rewrite(row.path, (tasks) => placeOf(tasks, row)?.line ?? null, (text) => (day === null ? withoutDay(text) : at === undefined ? withDay(text, day) : withDayAndTime(text, day, at)));
  if (changed === null) return null;
  const { line, before, after } = changed;
  if (before === after) return null;
  // Its words as they are in the text now, whether it was ticked since or not.
  const put = (was: string, is: string) => (say: Say) => rewrite(row.path, (_, texts) => (placeOf(texts, { line, done: row.done, text: was }) ?? placeOf(texts, { line, done: !row.done, text: was }))?.line ?? null, () => is, say);
  return { back: put(after, before), again: put(before, after) };
}

/** Changes the text of the to-do that `find` picks, from the page's to-dos as the lists show them and as the text has
 * them. Gives back its text before and after, null when it is not there any more. */
function rewrite(path: string, find: (tasks: readonly TaskRow[], texts: readonly Task[]) => number | null, change: (text: string) => string | null, say: Say = useWorkspace.getState().toast): Promise<{ line: number; before: string; after: string } | null> {
  const { client } = useWorkspace.getState();
  if (!client) return Promise.resolve(null);
  return inTurn(path, async () => {
    try {
      await flushPath(path);
      const fresh = await client.noteTasks(path);
      const body = splitFrontmatter(fresh.note.text).body;
      const texts = tasksIn(body);
      const line = find(fresh.tasks, texts);
      const task = texts.find((t) => t.line === line);
      const next = task ? change(task.text) : null;
      const saved = task && next !== null ? setTaskText(body, task, next) : null;
      if (!task || next === null || saved === null) {
        say(MOVED, "failed");
        return null;
      }
      const { status, note } = await client.saveBody(fresh.note.meta.path, saved, fresh.note.hash);
      landed(note);
      if (status === "conflict") {
        say(MOVED, "failed");
        return null;
      }
      return { line: task.line, before: task.text, after: next };
    } catch (err) {
      say(message(err), "failed");
      return null;
    }
  });
}

/** Puts to-dos, as Markdown, under the page's "To-dos", which is made at the end of the page the first time. Gives back
 * the page as it is then; null when it was refused, with a notice saying why. Ctrl+Z takes them away again. */
export async function putTodos(path: string, markdown: string, said: string): Promise<NoteFile | null> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return null;
  const put = (say: Say) =>
    inTurn(path, async () => {
      try {
        await flushPath(path);
        const added = await appendTodos(client, path, markdown);
        landed(added.note);
        return added;
      } catch (err) {
        say(message(err), "failed");
        return null;
      }
    });
  const added = await put(toast);
  if (!added) return null;
  let last = added;
  remember(said, {
    run: (say) => takeAway(path, last, markdown, say),
    again: async (say) => {
      const again = await put(say);
      if (again) last = again;
      return again !== null;
    },
  });
  return added.note;
}

/** Takes to-dos that were just added off the page: the page as it was, or, when more was written since, only their own lines. */
function takeAway(path: string, { note, before }: { note: NoteFile; before: NoteFile }, markdown: string, say: Say): Promise<boolean> {
  const { client } = useWorkspace.getState();
  if (!client) return Promise.resolve(false);
  return inTurn(path, async () => {
    try {
      await flushPath(path);
      const now = await client.read(note.meta.path);
      const { body } = splitFrontmatter(now.text);
      const without = now.hash === note.hash ? splitFrontmatter(before.text).body : withoutLines(body, markdown);
      const saved = without === null ? null : await client.saveBody(now.meta.path, without, now.hash);
      if (!saved || saved.status === "conflict") {
        say(CHANGED_SINCE, "failed");
        return false;
      }
      landed(saved.note);
      return true;
    } catch (err) {
      say(message(err), "failed");
      return false;
    }
  });
}

/** `body` without the lines of `markdown`, where they stand together only once; null otherwise. */
export function withoutLines(body: string, markdown: string): string | null {
  const [lines, gone] = [body.split(/(?<=\n)/), markdown.split("\n")];
  const bare = lines.map((line) => line.replace(/\r?\n$/, ""));
  const at = bare.flatMap((_, i) => (gone.every((line, k) => bare[i + k] === line) ? [i] : []));
  return at.length === 1 ? [...lines.slice(0, at[0]), ...lines.slice(at[0]! + gone.length)].join("") : null;
}

/** Adds what was typed as an open to-do under the page's "To-dos", its day and tags read as everywhere. False when it was refused. */
export async function addTodo(path: string, text: string): Promise<boolean> {
  const words = text.replace(/\s+/g, " ").trim();
  if (!words) return false;
  const { readThought } = await loadReader();
  const { markdown, line } = readThought(words, { weekStart: usePrefs.getState().weekStart, todo: true });
  return (await putTodos(path, markdown, `Added “${withoutDay(line)}”`)) !== null;
}
