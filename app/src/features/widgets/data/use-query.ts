// A question asked of the window's own notes and to-dos, answered again
// whenever they change. Nothing is read or worked out while its tab is hidden
// (its subscriptions rest) or while the part is scrolled out of sight.

import { useMemo, useRef, type RefObject } from "react";

import { useToday } from "../../../lib/use-today";
import type { NoteMeta } from "../../../lib/vault/types";
import { useTaskList, type ListedTask } from "../../dashboard/task-rows";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { noteAt } from "../../workspace/tree";
import type { Part } from "../model/types";
import type { WidgetHost } from "../view/host";
import { itemsOfPages, itemsOfTasks, type Item } from "./groups";
import { missing, pagesFor, questionOf, tasksFor, type Question } from "./query";
import { useInView } from "./tick";

const NO_NOTES: readonly NoteMeta[] = [];

/** The value while `live`, and the last one it had then while not. */
export function useHeld<T>(value: T, live: boolean): T {
  const held = useRef(value);
  if (live) held.current = value;
  return held.current;
}

export interface Answer {
  question: Question;
  /** The to-dos that fit; null while they are read, and for a question about pages. */
  tasks: readonly ListedTask[] | null;
  /** The pages that fit; null for a question about to-dos. */
  pages: readonly NoteMeta[] | null;
  /** Both as one kind of thing, for counting and gathering; null while they are read. */
  items: readonly Item[] | null;
  /** Every note, as it was looked at. */
  notes: readonly NoteMeta[];
  /** Why nothing can be found, in one line. */
  problem: string | null;
  today: string;
  weekStart: number;
}

/** `where` is the part's own element. With `asked` false nothing is looked up (a part with rows of its own). */
export function useQuestion(part: Part, host: WidgetHost, where: RefObject<Element | null>, asked = true): Answer {
  const live = useInView(where) && asked;
  const notes = useHeld<readonly NoteMeta[]>(useWorkspace((s) => (live ? s.notes : NO_NOTES)), live);
  const today = useToday();
  const weekStart = usePrefs((s) => s.weekStart);
  const path = host.pagePath;
  const question = useMemo(() => {
    const here = path === null ? undefined : noteAt(notes, path);
    return questionOf(part, { path, project: here?.project ?? /^projects\/([^/]+)\//.exec(path ?? "")?.[1] ?? null, title: here?.title ?? null });
  }, [part, path, notes]);
  const ofTasks = question.show === "tasks";
  const rows = useHeld(useTaskList(live && ofTasks), live);
  return useMemo(() => {
    const tasks = ofTasks && rows && asked ? tasksFor(question, rows, notes, today, weekStart) : null;
    const pages = !ofTasks && asked ? pagesFor(question, notes, today, weekStart) : null;
    const items = tasks ? itemsOfTasks(tasks, notes) : pages ? itemsOfPages(pages) : null;
    return { question, tasks, pages, items, notes, problem: asked ? missing(question, notes) : null, today, weekStart };
  }, [question, ofTasks, rows, asked, notes, today, weekStart]);
}
