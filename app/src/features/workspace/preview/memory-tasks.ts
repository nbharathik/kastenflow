// Many to-dos changed as one in the browser preview, as kasten-core does it
// (engine/task_many.rs): everything is worked out before anything is written,
// so one that cannot be changed refuses all. There is no history, so no commit.

import { withDay, withoutDay } from "../../../lib/repeat";
import { tickBody } from "../../../lib/repeat-tick";
import { MAX_TASK_CHANGES, type PageChange, type TasksChanged, type TodoChange } from "../../../lib/vault/task-types";
import type { NoteFile, VaultClient } from "../../../lib/vault/types";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { setTaskText, tasksIn } from "../tasks";
import { checkProps } from "./props-check";

type Ops = Pick<VaultClient, "read" | "saveBody" | "updateProps" | "tagSchemas">;

export async function changeTasksIn(vault: Ops, todos: readonly TodoChange[], pages: readonly PageChange[], today: string): Promise<TasksChanged> {
  if (todos.length + pages.length === 0) throw new Error("Name at least one to-do to change");
  if (todos.length + pages.length > MAX_TASK_CHANGES) throw new Error(`Change at most ${MAX_TASK_CHANGES} to-dos at a time`);
  if (new Set(todos.map((t) => `${t.line} ${t.path}`)).size < todos.length) throw new Error("The same to-do is named twice. Nothing was changed");

  const next: TasksChanged["next"] = [];
  const bodies: { note: NoteFile; body: string }[] = [];
  for (const path of new Set(todos.map((t) => t.path))) {
    const note = await vault.read(path);
    let { body } = splitFrontmatter(note.text);
    const read = tasksIn(body);
    const refused = (why: string) => new Error(`Nothing was changed. In “${note.meta.title}”: ${why}`);
    const written: TasksChanged["next"] = [];
    // From the bottom up: what one that repeats writes is under it, so the lines still to come stay where they were read.
    for (const { base, line, day, done } of todos.filter((t) => t.path === path).sort((a, b) => b.line - a.line)) {
      if (base !== note.hash) throw new Error(`“${note.meta.title}” changed since its to-dos were read, so nothing was changed. Try again`);
      if (!read.some((t) => t.line === line)) throw refused(`Line ${line} is not a to-do`);
      if (day !== undefined) {
        const task = tasksIn(body).find((t) => t.line === line)!;
        const text = day === null ? withoutDay(task.text) : withDay(task.text, day);
        const dated = text === null ? null : setTaskText(body, task, text);
        if (dated === null) throw refused(`“${day}” is not a day (YYYY-MM-DD)`);
        body = dated;
      }
      const ticked = done === undefined ? null : tickBody(body, tasksIn(body), line, done, today);
      if (!ticked) continue;
      body = ticked.body;
      if (ticked.next) written.unshift({ path, due: ticked.next.due });
    }
    next.push(...written);
    bodies.push({ note, body });
  }
  const schemas = await vault.tagSchemas();
  const props: PageChange[] = [];
  for (const page of pages) {
    const { meta } = await vault.read(page.path);
    const checked = checkProps(schemas, meta.tags, page.props);
    if (Object.entries(checked).some(([key, value]) => JSON.stringify(meta.props[key] ?? null) !== JSON.stringify(value))) props.push({ path: page.path, props: checked });
  }

  const notes = new Map<string, NoteFile>();
  for (const { note, body } of bodies) {
    const saved = await vault.saveBody(note.meta.path, body, note.hash);
    if (saved.status === "written") notes.set(note.meta.path, saved.note);
  }
  for (const page of props) notes.set(page.path, await vault.updateProps(page.path, page.props));
  return { notes: [...notes.values()], next, commit: null };
}
