// Compares two saved Criterion runs and fails when a bench got slower by more
// than the limit.
//
//   node scripts/compare-bench.mjs [criterion-dir] [--baseline main] [--current new]
//                                  [--limit 20] [--only "search"]... [--keep-new]
//
// Criterion keeps each run of a bench in <group>/<bench>/<run name>/estimates.json
// (the run `new` is the latest one; `--save-baseline main` writes `main`).
// The median is compared: it moves less than the mean when a runner is noisy.
// Hosted runners also differ as a whole: one night every bench is 18% faster, the
// next all are slower. So a bench is held against how the whole run went, and only
// a run that is much slower altogether fails as such.
//
// A bench that was added since has no saved numbers. It is listed, and with
// `--keep-new` its numbers are saved, so that the next run can compare it.
//
// With GITHUB_STEP_SUMMARY set, the table is added to the job summary too.
//
//   node scripts/compare-bench.mjs --window [results-dir]      (default: dev/perf/results)
//
// holds the latest reports of the window's bench against fixed limits instead
// (bench-limits.mjs).

import { appendFileSync, cpSync, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { checkWindow } from "./bench-limits.mjs";

/** A bench may get this many percent slower before the job fails. */
export const LIMIT_PERCENT = 20;

/** The whole run may be this many percent slower: more than runners differ. */
export const PACE_LIMIT_PERCENT = 50;

/** With fewer benches than this, "how the whole run went" says nothing. */
const PACE_FROM = 8;

/** The median time of one run in nanoseconds, or null when the file has none. */
export function readEstimate(path) {
  try {
    const json = JSON.parse(readFileSync(path, "utf8"));
    const value = (json.median ?? json.mean)?.point_estimate;
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

/** Every folder under `root` that holds one of the two runs: [{ name, path, saved, ran }]. */
function benches(root, baseline, current) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      if (entry === "report") continue;
      const path = join(dir, entry);
      if (!statSync(path).isDirectory()) continue;
      const saved = existsSync(join(path, baseline, "estimates.json"));
      const ran = existsSync(join(path, current, "estimates.json"));
      if (saved || ran) found.push({ name: relative(root, path).split(sep).join("/"), path, saved, ran });
      else walk(path);
    }
  };
  walk(root);
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

/** The benches that have both runs: [{ name, base, current }]. */
export function collect(root, baseline, current) {
  return benches(root, baseline, current)
    .filter((bench) => bench.saved && bench.ran)
    .map((bench) => ({
      name: bench.name,
      base: readEstimate(join(bench.path, baseline, "estimates.json")),
      current: readEstimate(join(bench.path, current, "estimates.json")),
    }))
    .filter((row) => row.base !== null && row.current !== null);
}

/** The names of the benches that ran and have no saved numbers yet. With `keep` they are saved now. */
export function unsaved(root, baseline, current, keep = false) {
  const added = benches(root, baseline, current).filter((bench) => bench.ran && !bench.saved);
  if (keep) for (const bench of added) cpSync(join(bench.path, current), join(bench.path, baseline), { recursive: true });
  return added.map((bench) => bench.name);
}

/** How the whole run went against the saved one, in percent: the median change, or 0 with only a few benches. */
export function pace(rows) {
  const changes = rows.filter((row) => row.base > 0).map((row) => row.current / row.base);
  if (changes.length < PACE_FROM) return 0;
  changes.sort((a, b) => a - b);
  const middle = changes.length >> 1;
  const median = changes.length % 2 ? changes[middle] : (changes[middle - 1] + changes[middle]) / 2;
  return (median - 1) * 100;
}

/**
 * Adds the change in percent and whether the bench got slower by more than the limit, the pace of the whole run
 * taken out. `only` keeps benches whose name has one of its words.
 */
export function judge(rows, limit = LIMIT_PERCENT, only = []) {
  const run = 1 + pace(rows) / 100;
  return rows
    .filter((row) => only.length === 0 || only.some((word) => row.name.toLowerCase().includes(word.toLowerCase())))
    .map((row) => {
      const ratio = row.base > 0 ? row.current / row.base : 1;
      // Rounded, so that exactly the limit does not fail over the last digit of a division.
      const own = Math.round((ratio / run - 1) * 1e6) / 1e4;
      return { ...row, change: (ratio - 1) * 100, own, failed: own > limit };
    });
}

export function formatTime(ns) {
  if (ns >= 1e9) return `${(ns / 1e9).toFixed(2)} s`;
  if (ns >= 1e6) return `${(ns / 1e6).toFixed(2)} ms`;
  if (ns >= 1e3) return `${(ns / 1e3).toFixed(2)} µs`;
  return `${ns.toFixed(0)} ns`;
}

/** A Markdown table, the slowest changes first. */
export function table(rows, limit = LIMIT_PERCENT) {
  const lines = [`| Bench | Saved | Now | Change | Against the run | Limit ${limit}% |`, "|---|---:|---:|---:|---:|:---:|"];
  for (const row of [...rows].sort((a, b) => b.own - a.own)) {
    lines.push(`| ${row.name} | ${formatTime(row.base)} | ${formatTime(row.current)} | ${percent(row.change)} | ${percent(row.own)} | ${row.failed ? "FAIL" : "ok"} |`);
  }
  return lines.join("\n");
}

function percent(value) {
  return `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
}

function parse(argv) {
  const options = { root: "target/criterion", baseline: "main", current: "new", limit: LIMIT_PERCENT, only: [], keepNew: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--baseline") options.baseline = argv[++i];
    else if (arg === "--current") options.current = argv[++i];
    else if (arg === "--limit") options.limit = Number(argv[++i]);
    else if (arg === "--only") options.only.push(argv[++i]);
    else if (arg === "--keep-new") options.keepNew = true;
    else options.root = arg;
  }
  return options;
}

function mainWindow(dir = "dev/perf/results") {
  const { text, code } = checkWindow(dir);
  (code === 2 ? console.error : console.log)(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Window bench\n\n${text}\n`);
  process.exit(code);
}

function main() {
  if (process.argv[2] === "--window") return mainWindow(process.argv[3]);
  const options = parse(process.argv.slice(2));
  if (!existsSync(options.root)) {
    console.error(`No Criterion results in ${options.root}.`);
    process.exit(2);
  }
  const all = collect(options.root, options.baseline, options.current);
  const rows = judge(all, options.limit, options.only);
  if (rows.length === 0) {
    console.error(`No bench has both a "${options.baseline}" and a "${options.current}" run.`);
    process.exit(2);
  }
  const failed = rows.filter((row) => row.failed);
  const run = pace(all);
  const slow = run > PACE_LIMIT_PERCENT;
  // Numbers from a run that failed are not a measure for the next one.
  const added = unsaved(options.root, options.baseline, options.current, options.keepNew && failed.length === 0 && !slow);
  const said = [
    `The whole run is ${percent(run)} against the saved one${slow ? ": too slow, whatever the runner" : ""}.`,
    failed.length === 0 ? `All ${rows.length} benches are within ${options.limit}% of that.` : `${failed.length} of ${rows.length} benches are over ${options.limit}% slower than that.`,
  ];
  if (added.length > 0) said.push(`No saved numbers yet: ${added.join("; ")}.`);
  const text = `${table(rows, options.limit)}\n\n${said.join("\n")}\n`;
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Bench comparison\n\n${text}`);
  const passed = failed.length === 0 && !slow;
  if (process.env.GITHUB_OUTPUT && passed && options.keepNew && added.length > 0) appendFileSync(process.env.GITHUB_OUTPUT, "added=true\n");
  process.exit(passed ? 0 : 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
