// `window.__kastenBench`: scripted timings for opening pages, typing in the
// palette and memory, run from the console of a dev or bench build.
// Dev and bench builds only (see main.tsx).

import { setTracing } from "../../lib/trace";
import type { BenchOpts } from "./pages";
import { post, type Report } from "./report";
import { heap } from "./scenarios/heap";
import { kept } from "./scenarios/kept";
import { open } from "./scenarios/open";
import { palette } from "./scenarios/palette";
import { rapid } from "./scenarios/rapid";
import { record, stop } from "./scenarios/record";

const SCENARIOS: Record<string, (opts: BenchOpts) => Promise<Report>> = { open, rapid, kept, palette, heap };

export interface KastenBench {
  list(): string[];
  run(name: string, opts?: BenchOpts): Promise<Report>;
  record: typeof record;
  stop: typeof stop;
}

declare global {
  interface Window {
    __kastenBench?: KastenBench;
  }
}

async function run(name: string, opts: BenchOpts = {}): Promise<Report> {
  const scenario = SCENARIOS[name];
  if (!scenario) throw new Error(`No scenario "${name}". Try: ${Object.keys(SCENARIOS).join(", ")}`);
  setTracing(true);
  const report = await scenario(opts);
  console.table({ scenario: report.scenario, env: report.env, runs: report.runs, median: report.median, p95: report.p95, worst: report.worst, longTasks: report.longTasks.count });
  if (Object.keys(report.split).length > 0) console.table(report.split);
  await post(report);
  return report;
}

export function installBench(): void {
  setTracing(true);
  window.__kastenBench = { list: () => Object.keys(SCENARIOS), run, record, stop };
  console.log("KastenFlow bench ready: __kastenBench.list()");
}
