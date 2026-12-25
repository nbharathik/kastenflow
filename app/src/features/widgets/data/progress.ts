// How far something is: the to-dos of a page, or those of a project's notes
// from the list the dashboards share.

import { useMemo } from "react";

import type { NoteMeta, TaskRow } from "../../../lib/vault/types";
import { useTaskList } from "../../dashboard/task-rows";
import { titleOf } from "../../workspace/names";
import { useWorkspace } from "../../workspace/store";
import { tasksIn } from "../../workspace/tasks";
import { noteAt, projects } from "../../workspace/tree";

export interface Done {
  done: number;
  all: number;
}

const count = (rows: readonly Pick<TaskRow, "done">[]): Done => ({ done: rows.filter((row) => row.done).length, all: rows.length });

export const doneOnPage = (body: string): Done => count(tasksIn(body));

/** The folder name of the project called `named` (by title or folder); `this`, or nothing, is that of the page at `from`. Null when there is none. */
export function projectNamed(notes: readonly NoteMeta[], named: string | undefined, from: string | null): string | null {
  const wanted = named?.trim().toLowerCase() ?? "";
  if (!wanted || wanted === "this") return (from && noteAt(notes, from)?.project) || null;
  const all = projects(notes);
  return (all.find((p) => p.project?.toLowerCase() === wanted) ?? all.find((p) => titleOf(p).trim().toLowerCase() === wanted))?.project ?? null;
}

/** The to-dos in the notes of the project's folder, as `NoteMeta.project` has it. */
export const doneInProject = (rows: readonly TaskRow[], notes: readonly NoteMeta[], folder: string): Done => count(rows.filter((row) => noteAt(notes, row.path)?.project === folder));

/** A project's to-dos, kept current; null until they are read, `problem` when there is no such project. */
export function useProjectDone(named: string | undefined, from: string | null): Done | { problem: string } | null {
  const notes = useWorkspace((s) => s.notes);
  const rows = useTaskList();
  return useMemo(() => {
    const folder = projectNamed(notes, named, from);
    if (!folder) return { problem: !named || named.trim().toLowerCase() === "this" ? "This page is in no project" : `There is no project called “${named}”` };
    return rows && doneInProject(rows, notes, folder);
  }, [notes, rows, named, from]);
}
