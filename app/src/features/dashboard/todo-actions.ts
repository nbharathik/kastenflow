// Ticking, dating and adding to-dos from a dashboard. Each is one core op on the
// note; a page open on it has its typing saved first and takes the change in
// after, so the editor never saves over it (as the right panel does).

import { dayFrom, shortDay } from "../../lib/dates";
import { withDay, withoutDay } from "../../lib/repeat";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import type { NoteFile, TaskRow } from "../../lib/vault/types";
import { flushPath, takeIn, track } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { setTaskText, tasksIn, type Task } from "../workspace/tasks";
import { insist, undoMany } from "../workspace/undo-many";
import { remember, type Say } from "../workspace/undo";
import { placeOf, useTaskRows } from "./task-rows";

/** The heading a project page keeps its own to-dos under. */
export const TODO_HEADING = "To-dos";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Takes in a write to a note: the list, and the pages open on it. */
function landed(note: NoteFile): void {
  useWorkspace.getState().noteChanged(note.meta);
  takeIn(note);
}

/** The last change waiting for each page. */
const turns = new Map<string, Promise<unknown>>();

/** Changes to the to-dos of one page come one after the other, each on what the one before it wrote. The list is read
 * again after the last. The app waits for them before it closes. */
function inTurn<T>(path: string, change: () => Promise<T>): Promise<T> {
  const mine = track((turns.get(path) ?? Promise.resolve()).then(change));
  const last = mine
    // Whoever asked for the change says why it failed; the next one goes on.
    .catch(() => {})
    .then(() => {
      if (turns.get(path) !== last) return;
      turns.delete(path);
      return useTaskRows.getState().load();
    });
  turns.set(path, last);
  return mine;
}

const CHANGED = "That to-do changed meanwhile; open the page to tick it";
const MOVED = "That to-do changed meanwhile; open the page to change its day";

/** Ticks a to-do, or unticks it. No notice says so, as the box does; Ctrl+Z takes it back all the same. */
export async function tickTask(row: TaskRow): Promise<void> {
  const told = await flip(row, undefined, true);
  if (told === null) return;
  const { now, next } = told;
  remember(`${row.done ? "Unticked" : "Ticked"} “${row.text}”`, { run: (say) => flip(now, say), again: (say) => flip({ ...now, done: row.done }, say) });
  // A to-do that repeats: its next one is in the list below, or on a day the list does not show.
  if (next) useWorkspace.getState().toast(`Comes back ${next === dayFrom(1) ? "tomorrow" : `on ${shortDay(next)}`}`);
}

/** Ticks several to-dos, or unticks them, with one notice and one Undo for all. Each is in the state its row says. */
export async function tickTasks(rows: readonly TaskRow[]): Promise<void> {
  if (rows.length < 2) return void (rows[0] && (await tickTask(rows[0])));
  const told = await Promise.all(rows.map((row) => flip(row, undefined, true)));
  const done = told.flatMap((t) => (t ? [t.now] : []));
  if (done.length === 0) return;
  const many = `${done.length} ${done.length === 1 ? "to-do" : "to-dos"}`;
  const ticked = done.every((row) => row.done) ? "Ticked" : done.some((row) => row.done) ? "Changed" : "Unticked";
  useWorkspace.getState().toast(`${ticked} ${many}`, { label: "Undo", run: undoMany(done, { name: (row) => row.text, back: (row) => insist((say) => flip(row, say)), did: "were put back", gone: "was changed since" }) });
}

/** Writes the other state of the to-do `row`, wherever it stands by now, and gives it back as it is then, with the day of
 * the next one when ticking wrote it; null when it changed meanwhile. `still` keeps the lists as they are for a moment. */
function flip(row: TaskRow, say: Say = useWorkspace.getState().toast, still = false): Promise<{ now: TaskRow; next: string | null } | null> {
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
  if (put) remember(`${day === null ? "Took the day off" : "Moved"} “${row.text}”`, { run: put.back, again: put.again });
}

/** The same for several to-dos, with one notice and one Undo for all. `said` is the day in words. */
export async function setTaskDays(rows: readonly TaskRow[], day: string | null, said: string): Promise<void> {
  if (rows.length < 2) return void (rows[0] && (await setTaskDay(rows[0], day)));
  const put = (await Promise.all(rows.map(async (row) => ({ row, way: await writeDay(row, day) })))).flatMap(({ row, way }) => (way ? [{ row, back: way.back }] : []));
  if (put.length === 0) return;
  const many = `${put.length} ${put.length === 1 ? "to-do" : "to-dos"}`;
  useWorkspace.getState().toast(`Set ${many} to ${said}`, { label: "Undo", run: undoMany(put, { name: (p) => p.row.text, back: (p) => insist(p.back), did: "got the old day back", gone: "was changed since" }) });
}

/** Writes the day, and gives the ways back and forth; null when nothing was changed. */
async function writeDay(row: TaskRow, day: string | null) {
  const changed = await rewrite(row.path, (tasks) => placeOf(tasks, row)?.line ?? null, (text) => (day === null ? withoutDay(text) : withDay(text, day)));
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

/** Whether the body has a heading called `heading`, at any level. */
export function hasHeading(body: string, heading: string): boolean {
  const wanted = heading.trim().toLowerCase();
  let fence = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^\s{0,3}(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (m && m[1]!.trim().toLowerCase() === wanted) return true;
  }
  return false;
}

/** Adds an open to-do at the end of the page's "To-dos" section, which is
 * made at the end of the page the first time. False when it was refused. */
export async function addTodo(path: string, text: string): Promise<boolean> {
  const { client, toast } = useWorkspace.getState();
  const words = text.replace(/\s+/g, " ").trim();
  if (!client || !words) return false;
  const line = `- [ ] ${words}`;
  return inTurn(path, async () => {
    try {
      await flushPath(path);
      const { body } = splitFrontmatter((await client.read(path)).text);
      const saved = hasHeading(body, TODO_HEADING) ? await client.append(path, line, TODO_HEADING) : await client.append(path, `## ${TODO_HEADING}\n\n${line}`, null);
      landed(saved);
      return true;
    } catch (err) {
      toast(message(err), "failed");
      return false;
    }
  });
}
