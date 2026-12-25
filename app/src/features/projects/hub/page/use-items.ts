// The projects as the page of all projects shows them, kept up to date by the
// window's own lists: a to-do ticked anywhere, a page written by an agent or
// the clock passing midnight shows without opening the page again.

import { useDeferredValue, useEffect, useMemo, useState } from "react";

import { useToday } from "../../../../lib/use-today";
import { useTaskList, useTaskRows } from "../../../dashboard/task-rows";
import { schemaOf } from "../../../panel/properties/schemas";
import { useTags } from "../../../tags/store";
import { useReview } from "../../../review/store";
import { useWorkspace } from "../../../workspace/store";
import { taskKeys, TASK_TAG, type TaskKeys } from "../../tasks/model";
import { useSummaries } from "../use-summaries";
import { fixedDays, proposalsIn } from "./dates";
import { keepItems, keptItems } from "./kept";
import { itemOf, partsOf, type ProjectItem, type RecentThing } from "./item";
import { useFiles } from "./use-files";

export interface ProjectItems {
  /** Null until the first read of a vault not seen before. */
  items: ProjectItem[] | null;
  /** False while they are what was shown last time. */
  fresh: boolean;
  /** When the summaries were read. */
  now: number;
  today: string;
  /** How the vault's task tag says status and day: the task actions ask for it. */
  keys: TaskKeys;
  error: string | null;
  /** The projects are here, and the to-dos do not come. */
  noSteps: boolean;
  reload(): void;
}

const NO_LINES: never[] = [];
/** After this long without the to-dos the page says so, and shows the projects without them. */
const LATE_MS = 4000;

export function useProjectItems(): ProjectItems {
  const vault = useWorkspace((s) => s.client?.label ?? "");
  const { list, now, error, reload } = useSummaries();
  const ready = useWorkspace((s) => s.ready);
  const notes = useWorkspace((s) => s.notes);
  const read = useTaskList();
  const files: readonly RecentThing[] = useFiles();
  const schemas = useTags((s) => s.schemas);
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);
  const schema = schemaOf(schemas, TASK_TAG) ?? null;
  const today = useToday();
  const keys = useMemo(() => taskKeys(schema), [schema]);
  const waiting = read === null;
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (!waiting || list === null) return setLate(false);
    const timer = setTimeout(() => setLate(true), LATE_MS);
    return () => clearTimeout(timer);
  }, [waiting, list]);
  const lines = read ?? NO_LINES;
  // Typing in a page beside goes before counting its project again.
  const settled = useDeferredValue(notes);
  const counted = useMemo(() => partsOf(settled, lines, files, keys), [settled, lines, files, keys]);
  const fixed = useMemo(() => fixedDays(settled, schemas ?? NO_LINES, today), [settled, schemas, today]);
  // The same list Review and the count at its name in the sidebar are drawn from.
  const pending = useReview((s) => s.proposals);
  const proposals = useMemo(() => proposalsIn(pending), [pending]);
  const parts = useMemo(() => ({ ...counted, waiting, fixed, proposals }), [counted, waiting, fixed, proposals]);
  const pages = useMemo(() => new Map(settled.filter((n) => n.kind === "project").map((n) => [n.path, n])), [settled]);
  const items = useMemo(() => (ready ? (list?.map((s) => itemOf(s, pages.get(s.path) ?? null, parts, today, now)) ?? null) : null), [ready, list, pages, parts, today, now]);
  // What was shown last time stands until all of it is here again: nothing is drawn half and then once more.
  const whole = items !== null && (!waiting || late);
  const kept = useMemo(() => (whole ? null : keptItems(vault, today, Date.now())), [whole, vault, today]);
  useEffect(() => {
    if (whole && !waiting) keepItems(vault, items);
  }, [whole, waiting, vault, items]);
  return {
    items: whole ? items : (kept ?? items),
    fresh: whole || kept === null,
    now,
    today,
    keys,
    error,
    noSteps: late,
    reload: () => {
      reload();
      void useTaskRows.getState().load();
    },
  };
}
