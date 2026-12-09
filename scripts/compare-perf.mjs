// Compares a perf harness result with a saved baseline and with the budgets, and
// says plainly whether each scenario passed.
//
//   node scripts/compare-perf.mjs <result.json|dir> [--baseline <file>]
//                                 [--budgets <file>]
//
// A baseline or budgets file that is named but missing stops the run, so a
// typo never reads as "passed".
//
// A folder is read for its *.json results; the newest per scenario and env is
// compared. A baseline is one result or { "results": [...] }, matched on
// scenario and env. A result fails when its median is more than LIMIT_PERCENT
// worse than the baseline AND worse by more than a floor (so noise on tiny
// numbers never fails), or when a budgeted metric is out of bounds.
// With GITHUB_STEP_SUMMARY set, the table is added to the job summary too.

import { appendFileSync, existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

/** A median may get this many percent worse than the baseline... */
export const LIMIT_PERCENT = 20;
/** ...but only when it is also worse by more than this many ms (timings). */
export const FLOOR_MS = 2;
/** ...or this many ms (one frame at 60 Hz) for the scenarios that measure frames. */
export const FLOOR_FRAME_MS = 16.7;
/** Scenarios whose median is a frame time. */
export const FRAME_SCENARIOS = new Set(["kept", "slides-canvas", "board"]);

/** The key a result and its baseline share. */
export const keyOf = (r) => `${r.scenario}\u0000${r.env}`;

const isResult = (v) => v !== null && typeof v === "object" && typeof v.scenario === "string";

/** Every result in a parsed file: one result, a list, or { results: [...] }. */
export function resultsOf(json) {
  if (Array.isArray(json)) return json.filter(isResult);
  if (json && Array.isArray(json.results)) return json.results.filter(isResult);
  return isResult(json) ? [json] : [];
}

/** Reads a result file, or every *.json in a folder. Unreadable files are skipped. */
export function loadResults(path) {
  const files = statSync(path).isDirectory()
    ? readdirSync(path).filter((f) => f.endsWith(".json")).map((f) => join(path, f))
    : [path];
  const out = [];
  for (const file of files) {
    try {
      out.push(...resultsOf(JSON.parse(readFileSync(file, "utf8"))));
    } catch {
      // Not a result file.
    }
  }
  return out;
}

/** The newest result (by date) for each scenario and env. */
export function newestPerScenario(results) {
  const best = new Map();
  for (const r of results) {
    const key = keyOf(r);
    const old = best.get(key);
    if (!old || String(r.date ?? "") >= String(old.date ?? "")) best.set(key, r);
  }
  return [...best.values()].sort((a, b) => keyOf(a).localeCompare(keyOf(b)));
}

/** The value of a named metric: `extra` first, then the top level. */
export function metricOf(result, name) {
  const extra = result.extra?.[name];
  if (extra !== undefined) return extra;
  return result[name];
}

/** Baseline check on the median: { change (percent), floor, fail }. */
export function judgeBaseline(now, base, scenario = "") {
  const floor = FRAME_SCENARIOS.has(scenario) ? FLOOR_FRAME_MS : FLOOR_MS;
  const change = base > 0 ? ((now - base) / base) * 100 : 0;
  return { change, floor, fail: change > LIMIT_PERCENT && now - base > floor };
}

/** One check per named metric in a scenario's budget; entries with no limit are only noted. */
export function checkBudget(result, budget = {}) {
  const checks = [];
  for (const [metric, rule] of Object.entries(budget)) {
    const has = ["max", "min", "equals"].filter((k) => rule[k] !== undefined);
    if (has.length === 0) {
      checks.push({ metric, state: "noted", text: `${metric} (noted)` });
      continue;
    }
    const value = metricOf(result, metric);
    if (value === undefined || value === null) {
      checks.push({ metric, state: "missing", text: `${metric} missing` });
      continue;
    }
    const bad =
      (rule.max !== undefined && !(value <= rule.max)) ||
      (rule.min !== undefined && !(value >= rule.min)) ||
      (rule.equals !== undefined && value !== rule.equals);
    const limit = rule.max !== undefined ? `<= ${rule.max}` : rule.min !== undefined ? `>= ${rule.min}` : `= ${rule.equals}`;
    checks.push({ metric, state: bad ? "fail" : "ok", text: `${metric} ${value} ${limit}` });
  }
  return checks;
}

/** One table row: the verdict is "fail", "ok" or "new" (no baseline and no budget to check). */
export function judgeResult(result, baselines = [], budgets = {}) {
  const base = baselines.find((b) => keyOf(b) === keyOf(result));
  const checks = checkBudget(result, budgets[result.scenario]);
  const against = base ? judgeBaseline(result.median, base.median, result.scenario) : null;
  const measured = checks.filter((c) => c.state === "ok" || c.state === "fail");
  const failed = (against?.fail ?? false) || measured.some((c) => c.state === "fail");
  const verdict = failed ? "fail" : base || measured.length > 0 ? "ok" : "new";
  return { scenario: result.scenario, env: result.env, base: base?.median ?? null, now: result.median, against, checks, verdict };
}

const fmt = (n) => (Number.isFinite(n) ? `${Math.round(n * 10) / 10} ms` : "-");

/** A Markdown table: scenario, env, baseline, now, change, budget, verdict. */
export function table(rows) {
  const lines = ["| Scenario | Env | Baseline | Now | Change | Budget | Verdict |", "|---|---|---:|---:|---:|---|:---:|"];
  for (const row of rows) {
    const change = row.against ? `${row.against.change > 0 ? "+" : ""}${row.against.change.toFixed(1)}%` : "-";
    const budget = row.checks.length > 0 ? row.checks.map((c) => `${c.text}${c.state === "fail" ? " FAIL" : ""}`).join("; ") : "-";
    lines.push(`| ${row.scenario} | ${row.env} | ${row.base === null ? "-" : fmt(row.base)} | ${fmt(row.now)} | ${change} | ${budget} | ${row.verdict} |`);
  }
  return lines.join("\n");
}

/** The closing line: a scenario with nothing to compare against has not passed anything. */
export function summary(rows) {
  const failed = rows.filter((r) => r.verdict === "fail").length;
  const fresh = rows.filter((r) => r.verdict === "new").length;
  if (failed > 0) return `${failed} of ${rows.length} scenarios failed.`;
  if (fresh === rows.length) return `Nothing to compare: ${rows.length} new ${rows.length === 1 ? "scenario" : "scenarios"} with no baseline or budget.`;
  const passed = rows.length - fresh;
  return fresh === 0 ? `All ${rows.length} scenarios passed.` : `${passed} scenarios passed; ${fresh} new with no baseline or budget.`;
}

/** Files named on the command line that are not there. */
export function missingFiles(options, exists = existsSync) {
  return [options.baseline, options.budgets].filter((f) => f !== null && !exists(f));
}

function parse(argv) {
  const options = { input: null, baseline: null, budgets: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--baseline") options.baseline = argv[++i];
    else if (arg === "--budgets") options.budgets = argv[++i];
    else options.input = arg;
  }
  return options;
}

function main() {
  const options = parse(process.argv.slice(2));
  if (!options.input || !existsSync(options.input)) {
    console.error("Usage: node scripts/compare-perf.mjs <result.json|dir> [--baseline <file>] [--budgets <file>]");
    process.exit(2);
  }
  const results = newestPerScenario(loadResults(options.input));
  if (results.length === 0) {
    console.error(`No results in ${options.input}.`);
    process.exit(2);
  }
  const missing = missingFiles(options);
  if (missing.length > 0) {
    console.error(`Not found: ${missing.join(", ")}.`);
    process.exit(2);
  }
  const baselines = options.baseline ? loadResults(options.baseline) : [];
  const budgets = options.budgets ? JSON.parse(readFileSync(options.budgets, "utf8")) : {};
  const rows = results.map((r) => judgeResult(r, baselines, budgets));
  const failed = rows.filter((r) => r.verdict === "fail");
  const text = `${table(rows)}\n\n${summary(rows)}\n`;
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## Perf comparison\n\n${text}`);
  process.exit(failed.length === 0 ? 0 : 1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
