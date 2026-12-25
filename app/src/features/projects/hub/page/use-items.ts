// The projects as the page of all projects shows them, kept up to date by the
// window's own lists: a to-do ticked anywhere, a page written by an agent or
// the clock passing midnight shows without opening the page again.

import { useDeferredValue, useEffect, useMemo } from "react";

import { useToday } from "../../../../lib/use-today";
import { useTaskList } from "../../../dashboard/task-rows";
import { schemaOf } from "../../../panel/properties/schemas";
import { useTags } from "../../../tags/store";
import { useWorkspace } from "../../../workspace/store";
import { taskKeys, TASK_TAG, type TaskKeys } from "../../tasks/model";
import { useSummaries } from "../use-summaries";
import { itemOf, partsOf, type ProjectItem, type RecentThing } from "./item";
import { useFiles } from "./use-files";

export interface ProjectItems {
  /** Null until the first read of this vault. */
  items: ProjectItem[] | null;
  /** When the summaries were read. */
  now: number;
  today: string;
  /** How the vault's task tag says status and day: the task actions ask for it. */
  keys: TaskKeys;
  error: string | null;
  reload(): void;
}

const NO_LINES: never[] = [];

export function useProjectItems(): ProjectItems {
  const { list, now, error, reload } = useSummaries();
  const notes = useWorkspace((s) => s.notes);
  const lines = useTaskList() ?? NO_LINES;
  const files: readonly RecentThing[] = useFiles();
  const schemas = useTags((s) => s.schemas);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  const schema = schemaOf(schemas, TASK_TAG) ?? null;
  const today = useToday();
  const keys = useMemo(() => taskKeys(schema), [schema]);
  // Typing in a page beside goes before counting its project again.
  const settled = useDeferredValue(notes);
  const parts = useMemo(() => partsOf(settled, lines, files, keys), [settled, lines, files, keys]);
  const pages = useMemo(() => new Map(settled.filter((n) => n.kind === "project").map((n) => [n.path, n])), [settled]);
  const items = useMemo(() => list?.map((s) => itemOf(s, pages.get(s.path) ?? null, parts, today, now)) ?? null, [list, pages, parts, today, now]);
  return { items, now, today, keys, error, reload };
}
