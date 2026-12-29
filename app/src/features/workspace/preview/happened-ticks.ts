// Which to-dos a run of versions ticked: each version is held against the one
// before it, so a tick has the day and the writer of the version that made it.
// One taken back again is no tick, and neither is one that was done to begin with.

import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { tasksIn, type Task } from "../tasks";
import { metaFor } from "./note-meta";
import type { Version } from "./stored";
import { readableLine } from "./vault-text";

export interface Tick {
  text: string;
  version: Version;
}

const todosOf = (text: string): Task[] => tasksIn(splitFrontmatter(text).body);

/** The done to-dos of `tasks`, counted by their words. */
function doneCounts(tasks: readonly Task[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const task of tasks) if (task.done) counts.set(task.text, (counts.get(task.text) ?? 0) + 1);
  return counts;
}

/**
 * The to-do lines ticked in `versions` that are still done at their end.
 * `before` is the text they started from: "" for a page made in them.
 */
export function ticksIn(before: string, versions: readonly Version[]): Tick[] {
  // Every line that is done now, by its words: the tick that made it so, or null when it was done before.
  const done = new Map<string, (Tick | null)[]>();
  // Lines done before that were unticked or cut: done again, they are what they were.
  const were = new Map<string, number>();
  const add = (text: string, tick: Tick | null) => void done.set(text, [...(done.get(text) ?? []), tick]);
  let last = todosOf(before);
  for (const [text, n] of doneCounts(last)) for (let i = 0; i < n; i++) add(text, null);

  for (const version of versions) {
    if (version.text === null) continue;
    const next = todosOf(version.text);
    // A done line whose words were changed in place keeps the tick it had.
    if (next.length === last.length) {
      next.forEach((task, i) => {
        const old = last[i]!;
        if (!task.done || !old.done || task.text === old.text) return;
        add(task.text, done.get(old.text)?.pop() ?? null);
      });
    }
    const now = doneCounts(next);
    for (const [text, lines] of done) {
      while (lines.length > (now.get(text) ?? 0)) if (lines.pop() === null) were.set(text, (were.get(text) ?? 0) + 1);
    }
    for (const [text, n] of now) {
      for (let have = done.get(text)?.length ?? 0; have < n; have++) {
        const owed = were.get(text) ?? 0;
        if (owed > 0) were.set(text, owed - 1);
        add(text, owed > 0 ? null : { text: readableLine(text), version });
      }
    }
    last = next;
  }
  return [...done.values()].flat().filter((tick) => tick !== null);
}

/** Whether the page's own status says Done. */
const isDone = (path: string, text: string) => {
  const status = metaFor(path, text, 0).props.status;
  return typeof status === "string" && status.trim().toLowerCase() === "done";
};

/** The version that marked the task page at `path` Done, when it was not before and still is at the end. */
export function markedDone(path: string, before: string, versions: readonly Version[]): Version | null {
  if (isDone(path, before)) return null;
  let by: Version | null = null;
  for (const version of versions) {
    if (version.text === null) continue;
    if (!isDone(path, version.text)) by = null;
    else by ??= version;
  }
  return by;
}
