// The numbers beside the views in the sidebar: what waits in the Inbox and in
// Review, the to-dos that are due, and the terminals that run, also those
// whose tab was closed.

import { useEffect, useMemo } from "react";

import { useTaskRows } from "../../features/dashboard/task-rows";
import { inQueue } from "../../features/inbox/queue";
import { usePendingCount } from "../../features/review/store";
import { TERMINAL_VIEW, useRunningCount } from "../../features/terminal/store";
import { useWorkspace } from "../../features/workspace/store";
import { inboxCards } from "../../features/workspace/tree";
import { dayFrom } from "../../lib/dates";
import { useToday } from "../../lib/use-today";

/** Every to-do of the vault is read for its count, so only this long after the notes last changed: not at each save of a page being written. */
const SETTLE_MS = 1500;

export interface ViewCounts {
  /** By a view's id. */
  counts: Readonly<Record<string, number>>;
  /** The views in which something waits for the person: "All views" has a dot while one of them is not in the sidebar. */
  waiting: ReadonlySet<string>;
}

/** To-dos that are due today or before; 0 until they are read. */
function useDueCount(): number {
  const notes = useWorkspace((s) => s.notes);
  const client = useWorkspace((s) => s.client);
  useEffect(() => {
    if (!client) return;
    const timer = setTimeout(() => void useTaskRows.getState().load(), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [client, notes]);
  const rows = useTaskRows((s) => s.rows);
  return useMemo(() => {
    const today = dayFrom();
    return rows?.filter((r) => !r.done && r.due !== null && r.due <= today).length ?? 0;
  }, [rows]);
}

export function useViewCounts(): ViewCounts {
  const notes = useWorkspace((s) => s.notes);
  const today = useToday();
  // One put off to a later day does not wait for anybody until then.
  const inbox = useMemo(() => inboxCards(notes).filter((n) => inQueue(n, today)).length, [notes, today]);
  const review = usePendingCount();
  const tasks = useDueCount();
  const running = useRunningCount();
  return useMemo(
    () => ({ counts: { inbox, review, tasks, [TERMINAL_VIEW]: running }, waiting: new Set([...(inbox > 0 ? ["inbox"] : []), ...(review > 0 ? ["review"] : [])]) }),
    [inbox, review, tasks, running],
  );
}

const WORDS: Record<string, (n: number) => string> = {
  inbox: (n) => `${n} waiting`,
  review: (n) => `${n} waiting`,
  tasks: (n) => `${n} due`,
  [TERMINAL_VIEW]: (n) => `${n} running`,
};

/** What a view's number says, for its tooltip and for screen readers. */
export const countWords = (id: string, count: number): string => WORDS[id]?.(count) ?? String(count);
