// What a scenario reports: the summary of its runs, the split between the
// open marks, and the post to the results writer.

import { median, p95, worst } from "./measure";
import type { Seen } from "./watch-page";

export interface MarkLite {
  name: string;
  startTime: number;
}

export interface Run {
  ms: number;
  /** The `kasten:` marks inside this run's time window, in time order. */
  marks: MarkLite[];
  longTasks?: number[];
  /** What a person saw meanwhile, where a scenario looks at it. */
  seen?: Seen;
}

export interface Report {
  scenario: string;
  env: string;
  date: string;
  runs: number;
  median: number;
  p95: number;
  worst: number;
  longTasks: { count: number; worst: number };
  split: Record<string, number>;
  /** The worst of all runs, for scripts/bench-limits.mjs: these are counts, which a busy computer does not change. */
  seen?: Seen;
  extra: Record<string, unknown>;
}

const STEPS: [string, string, string][] = [
  ["wanted→read", "open:wanted", "open:read"],
  ["read→read-done", "open:read", "open:read-done"],
  ["read-done→loaded", "open:read-done", "open:loaded"],
  ["loaded→editor", "open:loaded", "open:editor"],
  ["editor→parsed", "open:editor", "open:parsed"],
  ["parsed→ready", "open:parsed", "open:ready"],
  ["ready→painted", "open:ready", "open:painted"],
];

/** The `kasten:` marks recorded from `from` to `to` (ms on the performance clock). */
export function marksBetween(from: number, to: number): MarkLite[] {
  return performance
    .getEntriesByType("mark")
    .filter((e) => e.name.startsWith("kasten:") && e.startTime >= from && e.startTime <= to)
    .map((e) => ({ name: e.name.slice("kasten:".length), startTime: e.startTime }));
}

/** Median ms between consecutive open marks. A pair missing from a run is left out of that step. */
export function split(runs: readonly Run[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [label, a, b] of STEPS) {
    const gaps: number[] = [];
    for (const run of runs) {
      const from = run.marks.find((m) => m.name === a);
      const to = from && run.marks.find((m) => m.name === b && m.startTime >= from.startTime);
      if (from && to) gaps.push(to.startTime - from.startTime);
    }
    if (gaps.length > 0) out[label] = round(median(gaps));
  }
  return out;
}

export function round(value: number): number {
  return Math.round(value * 10) / 10;
}

/** The worst of what the runs saw, or undefined when none looked. */
export function worstSeen(runs: readonly Run[]): Seen | undefined {
  const seen = runs.flatMap((run) => run.seen ?? []);
  if (seen.length === 0) return undefined;
  const most = (key: keyof Seen) => worst(seen.map((s) => s[key]));
  return { emptyMs: round(most("emptyMs")), shift: Math.round(most("shift") * 10_000) / 10_000, updates: most("updates") };
}

export function environment(): string {
  const tauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  if (tauri) return import.meta.env.DEV ? "tauri-dev" : "tauri-build";
  return import.meta.env.DEV ? "dev" : "preview";
}

export function summarise(scenario: string, env: string, runs: readonly Run[], extra: Record<string, unknown> = {}): Report {
  const times = runs.map((r) => r.ms);
  const tasks = runs.flatMap((r) => r.longTasks ?? []);
  return {
    scenario,
    env,
    date: new Date().toISOString(),
    runs: runs.length,
    median: round(median(times)),
    p95: round(p95(times)),
    worst: round(worst(times)),
    longTasks: { count: tasks.length, worst: round(worst(tasks)) },
    split: split(runs),
    seen: worstSeen(runs),
    extra,
  };
}

/** Sends the report to the preview's results writer; every failure is ignored (Tauri has no such route). */
export async function post(report: Report): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2000);
  try {
    await fetch("/__bench", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(report),
      signal: controller.signal,
    });
  } catch {
    // No writer here.
  } finally {
    clearTimeout(timer);
  }
}
