// A to-do from the line at the top of Home: it goes into today's journal, and
// Undo takes out that one line again, never anything written meanwhile.

import { nearDay, dayFrom } from "../../lib/dates";
import { todoMarkdown, type TodoLine } from "../../lib/todo-line";
import { addTodo, hasHeading, TODO_HEADING } from "../dashboard/todo-actions";
import { splitFrontmatter } from "../pages/markdown/frontmatter";
import { flushPath, takeIn } from "../workspace/page/open-page";
import { useWorkspace } from "../workspace/store";
import { NoLongerFits } from "../workspace/take-back";
import { tasksIn } from "../workspace/tasks";
import type { Say } from "../workspace/undo";

/** `body` without the open to-do that says `words` (the last one, where new ones go), and without the "To-dos" heading
 * when that was made for it (`made`) and nothing else stands under it. Null when it is not there as it was written, or
 * something was written under it. */
export function withoutTodo(body: string, words: string, made: boolean): string | null {
  const task = tasksIn(body).findLast((t) => !t.done && t.text.trim() === words);
  if (!task) return null;
  const lines = body.split(/(?<=\n)/);
  // A line that is indented belongs to it.
  if (/^[ \t]+\S/.test(lines[task.line + 1] ?? "")) return null;
  const [before, after] = [lines.slice(0, task.line), lines.slice(task.line + 1)];
  if (made && after.every((line) => !line.trim())) {
    const head = before.findLastIndex((line) => line.trim() !== "");
    if (before[head]?.trim() === `## ${TODO_HEADING}`) return before.slice(0, head).join("").replace(/\n(?:\r?\n)+$/, "\n");
  }
  return [...before, ...after].join("");
}

async function takeOut(path: string, words: string, made: boolean): Promise<boolean> {
  const { client, noteChanged } = useWorkspace.getState();
  if (!client) return false;
  // Typing waiting to be written stands in the page first, so the line is taken out of all of it.
  await flushPath(path);
  const now = await client.read(path);
  const body = withoutTodo(splitFrontmatter(now.text).body, words, made);
  const gone = new NoLongerFits("Not undone: that to-do changed since. Open today's journal to take it out.");
  if (body === null) throw gone;
  const { status, note } = await client.saveBody(path, body, now.hash);
  noteChanged(note.meta);
  takeIn(note);
  if (status === "conflict") throw gone;
  return true;
}

/** Writes the to-do and says so, with Undo; `open` goes to the journal instead. False when it was not written: the reason was said. */
export async function keepTodo(todo: TodoLine, { open = false }: { open?: boolean } = {}): Promise<boolean> {
  const { client, ensureJournal, openPath, toast } = useWorkspace.getState();
  const words = todoMarkdown(todo).replace(/\s+/g, " ").trim();
  if (!client || !todo.text) return false;
  const path = await ensureJournal();
  if (!path) return false;
  const had = await client.read(path).then(
    (page) => hasHeading(page.text, TODO_HEADING),
    // Not known: the heading then stays when the line is taken out.
    () => true,
  );
  if (!(await addTodo(path, words))) return false;
  if (open) openPath(path);
  const day = todo.day && nearDay(todo.day, dayFrom(0));
  toast(`Added “${todo.text}” to today's journal${day ? `, for ${/^\p{Lu}\p{Ll}+$/u.test(day) ? day.toLowerCase() : day}` : ""}`, {
    label: "Undo",
    run: async (say: Say) => {
      if (!(await takeOut(path, words, !had))) return false;
      say(`Took “${todo.text}” out again`);
      return true;
    },
    again: () => addTodo(path, words),
  });
  return true;
}
