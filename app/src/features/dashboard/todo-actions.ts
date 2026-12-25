// Ticking, dating and adding to-dos from a dashboard. Each is one core op on the
// note; a page open on it has its typing saved first and takes the change in
// after, so the editor never saves over it (as the right panel does).

import { dayFrom, shortDay } from "../../lib/dates";
import { withDay, withoutDay } from "../../lib/repeat";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import type { NoteFile, TaskRow } from "../../lib/vault/types";
import { flushPath, takeIn } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { setTaskText, tasksIn } from "../workspace/tasks";
import { remember, type Say } from "../workspace/undo";
import { useTaskRows } from "./task-rows";

/** The heading a project page keeps its own to-dos under. */
export const TODO_HEADING = "To-dos";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Takes in a write to a note: the list, and the pages open on it. */
function landed(note: NoteFile): void {
  useWorkspace.getState().noteChanged(note.meta);
  takeIn(note);
  void useTaskRows.getState().load();
}

const CHANGED = "That to-do changed meanwhile; open the page to tick it";
const MOVED = "That to-do changed meanwhile; open the page to change its day";

/** Ticks a to-do, or unticks it. No notice says so, as the box does; Ctrl+Z takes it back all the same. */
export async function tickTask(row: TaskRow): Promise<void> {
  const told = await flip(row);
  if (told === null) return;
  const { words, next } = told;
  const ticked = { ...row, done: !row.done };
  remember(`${row.done ? "Unticked" : "Ticked"} “${row.text}”`, { run: (say) => flip(ticked, words, say), again: (say) => flip(row, words, say) });
  // A to-do that repeats: its next one is in the list below, or on a day the list does not show.
  if (next) useWorkspace.getState().toast(`Comes back ${next === dayFrom(1) ? "tomorrow" : `on ${shortDay(next)}`}`);
}

/** Writes the other state of a to-do where it still stands as `row` has it, and gives back its words as they are in the
 * text, with the day of the next one when ticking wrote it; null when it changed meanwhile, or no longer says `words`. */
async function flip(row: TaskRow, words?: string, say: Say = useWorkspace.getState().toast): Promise<{ words: string; next: string | null } | null> {
  const { client } = useWorkspace.getState();
  if (!client) return null;
  try {
    await flushPath(row.path);
    const fresh = await client.read(row.path);
    const body = splitFrontmatter(fresh.text).body;
    const task = tasksIn(body).find((t) => t.line === row.line && t.done === row.done && (words === undefined || t.text === words));
    if (!task) {
      say(CHANGED, "failed");
      return null;
    }
    useTaskRows.getState().patch(row, !row.done);
    const { note, next } = await client.setTask(fresh.meta.path, row.line, !row.done, fresh.hash);
    landed(note);
    return { words: task.text, next: next?.due ?? null };
  } catch (err) {
    say(message(err), "failed");
    void useTaskRows.getState().load();
    return null;
  }
}

/** Gives a to-do another day, or takes its day away; Ctrl+Z gives the old one back. Only the words of its day change. */
export async function setTaskDay(row: TaskRow, day: string | null): Promise<void> {
  const words = await rewrite(row.path, row.line, null, (text) => (day === null ? withoutDay(text) : withDay(text, day)));
  if (words === null) return;
  const [before, after] = words;
  if (before === after) return;
  remember(`${day === null ? "Took the day off" : "Moved"} “${row.text}”`, {
    run: (say) => rewrite(row.path, row.line, after, () => before, say),
    again: (say) => rewrite(row.path, row.line, before, () => after, say),
  });
}

/** Changes the text of the to-do on `line`, if it still says `words` (null for whatever it says). Gives back the text before and after, null when it moved. */
async function rewrite(path: string, line: number, words: string | null, change: (text: string) => string | null, say: Say = useWorkspace.getState().toast): Promise<[string, string] | null> {
  const { client } = useWorkspace.getState();
  if (!client) return null;
  try {
    await flushPath(path);
    const fresh = await client.read(path);
    const body = splitFrontmatter(fresh.text).body;
    const task = tasksIn(body).find((t) => t.line === line && (words === null || t.text === words));
    const next = task ? change(task.text) : null;
    const saved = task && next !== null ? setTaskText(body, task, next) : null;
    if (!task || next === null || saved === null) {
      say(MOVED, "failed");
      return null;
    }
    const { status, note } = await client.saveBody(fresh.meta.path, saved, fresh.hash);
    landed(note);
    if (status === "conflict") {
      say(MOVED, "failed");
      return null;
    }
    return [task.text, next];
  } catch (err) {
    say(message(err), "failed");
    return null;
  }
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
}
