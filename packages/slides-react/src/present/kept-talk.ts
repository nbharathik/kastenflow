// What the presenter's window times, kept beside its page: the timer with its pause, and a run-through with all it has timed. A window
// that is loaded again, or closed and opened again in the middle of a talk, then goes on where it was. It is kept for the talk it belongs
// to (when that began tells one from another) and for no other, and only the last talk is kept. A storage that refuses is not an error:
// the window then times as it does without one.

import type { RehearsalRecord, RehearsalState } from "./rehearsal.ts";
import type { Stopwatch } from "./stopwatch.ts";

/** A run-through as it stands: how far it is, its clock, and once it has ended what it came to. */
export interface KeptRun {
  phase: "idle" | "running" | "paused" | "summary";
  clock: RehearsalState;
  record?: RehearsalRecord;
  /** Whether that record is among the rehearsals kept. */
  saved?: boolean;
}

export interface Kept {
  watch?: Stopwatch;
  run?: KeptRun;
}

export interface KeptTalk {
  /** What was kept for this talk; nothing when it is a new one. */
  read(): Kept;
  /** Keeps these, beside what was kept of the talk before. */
  keep(part: Kept): void;
}

const KEY = "kasten-slides-presenter-talk";

const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function readWatch(value: unknown): Stopwatch | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { start, stoppedAt } = value as Record<string, unknown>;
  return isNumber(start) && (stoppedAt === null || isNumber(stoppedAt)) ? { start, stoppedAt } : undefined;
}

/** The run in what was stored. It was written by this window, so only its shape is looked at. */
function readRun(value: unknown): KeptRun | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const run = value as KeptRun;
  const known = run.phase === "idle" || run.phase === "running" || run.phase === "paused" || (run.phase === "summary" && Array.isArray(run.record?.slides));
  return known && Array.isArray(run.clock?.slides) && run.clock.slides.every((slide) => Array.isArray(slide?.steps)) ? run : undefined;
}

/** What is kept of the talk that began at `since`, in `storage` (the page's local storage when left out). */
export function keptTalk(since: number, storage?: Storage): KeptTalk {
  const read = (): Kept => {
    try {
      const stored = JSON.parse((storage ?? localStorage).getItem(KEY) ?? "null") as Record<string, unknown> | null;
      if (stored?.since !== since) return {};
      const watch = readWatch(stored.watch);
      const run = readRun(stored.run);
      return { ...(watch ? { watch } : {}), ...(run ? { run } : {}) };
    } catch {
      return {};
    }
  };
  return {
    read,
    keep(part) {
      try {
        (storage ?? localStorage).setItem(KEY, JSON.stringify({ since, ...read(), ...part }));
      } catch {
        // Full, or refused: a window loaded again starts its clock anew.
      }
    },
  };
}
