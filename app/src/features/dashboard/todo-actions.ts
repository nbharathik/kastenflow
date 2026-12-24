// Ticking and adding to-dos from a dashboard. Each is one core op on the
// note; a page open on it has its typing saved first and takes the change in
// after, so the editor never saves over it (as the right panel does).

import { splitFrontmatter } from "../pages/markdown/frontmatter";
import type { NoteFile, TaskRow } from "../../lib/vault/types";
import { flushPath, takeIn } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { setTask, tasksIn } from "../workspace/tasks";
import { remember } from "../workspace/undo";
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

/** Ticks a to-do, or unticks it. No notice says so, as the box does; Ctrl+Z takes it back all the same. */
export async function tickTask(row: TaskRow): Promise<void> {
  const words = await flip(row);
  if (words === null) return;
  const ticked = { ...row, done: !row.done };
  remember(`${row.done ? "Unticked" : "Ticked"} “${row.text}”`, { run: () => flip(ticked, words), again: () => flip(row, words) });
}

/** Writes the other state of a to-do where it still stands as `row` has it, and gives back its words as they are in the
 * text; null when it changed meanwhile, or no longer says `words`. */
async function flip(row: TaskRow, words?: string): Promise<string | null> {
  const { client, toast } = useWorkspace.getState();
  if (!client) return null;
  try {
    await flushPath(row.path);
    const fresh = await client.read(row.path);
    const body = splitFrontmatter(fresh.text).body;
    const task = tasksIn(body).find((t) => t.line === row.line && t.done === row.done && (words === undefined || t.text === words));
    const next = task ? setTask(body, task, !row.done) : null;
    if (!task || next === null) {
      toast(CHANGED, "failed");
      return null;
    }
    useTaskRows.getState().patch(row, !row.done);
    const saved = await client.saveBody(fresh.meta.path, next, fresh.hash);
    landed(saved.note);
    if (saved.status === "conflict") {
      toast(CHANGED, "failed");
      return null;
    }
    return task.text;
  } catch (err) {
    toast(message(err), "failed");
    void useTaskRows.getState().load();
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
