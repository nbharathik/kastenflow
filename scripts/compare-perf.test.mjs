import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import {
  checkBudget,
  judgeBaseline,
  judgeResult,
  loadResults,
  metricOf,
  missingFiles,
  newestPerScenario,
  resultsOf,
  summary,
  table,
} from "./compare-perf.mjs";

test("a named baseline or budgets file that is not there is reported, never read as empty", () => {
  const exists = (f) => f === "here.json";
  assert.deepEqual(missingFiles({ baseline: "gone.json", budgets: "here.json" }, exists), ["gone.json"]);
  assert.deepEqual(missingFiles({ baseline: null, budgets: "typo.json" }, exists), ["typo.json"]);
  assert.deepEqual(missingFiles({ baseline: null, budgets: null }, exists), []);
});

test("scenarios with nothing to compare against are not called passed", () => {
  assert.equal(summary([{ verdict: "new" }, { verdict: "new" }]), "Nothing to compare: 2 new scenarios with no baseline or budget.");
  assert.equal(summary([{ verdict: "ok" }, { verdict: "new" }]), "1 scenarios passed; 1 new with no baseline or budget.");
  assert.equal(summary([{ verdict: "ok" }, { verdict: "ok" }]), "All 2 scenarios passed.");
  assert.equal(summary([{ verdict: "fail" }, { verdict: "new" }]), "1 of 2 scenarios failed.");
});

const result = (scenario, median, more = {}) => ({
  scenario,
  env: "preview",
  date: "2026-12-01T10:00:00.000Z",
  runs: 5,
  median,
  p95: median,
  worst: median,
  longTasks: { count: 0, worst: 0 },
  split: {},
  extra: {},
  ...more,
});

test("25% worse but under the floor passes", () => {
  assert.equal(judgeBaseline(5, 4, "open").fail, false); // +25%, +1 ms
  assert.equal(judgeResult(result("open", 5), [result("open", 4)], {}).verdict, "ok");
});

test("25% worse and over the floor fails", () => {
  assert.equal(judgeBaseline(50, 40, "open").fail, true); // +25%, +10 ms
  assert.equal(judgeResult(result("open", 50), [result("open", 40)], {}).verdict, "fail");
});

test("frame scenarios use one frame as the floor", () => {
  assert.equal(judgeBaseline(30, 20, "kept").fail, false); // +50%, +10 ms < 16.7
  assert.equal(judgeBaseline(40, 20, "kept").fail, true);
});

test("under 20% worse passes, even over the floor", () => {
  assert.equal(judgeBaseline(115, 100, "open").fail, false);
});

test("a baseline matches on scenario and env", () => {
  const other = { ...result("open", 1), env: "tauri-build" };
  assert.equal(judgeResult(result("open", 500), [other], {}).verdict, "new");
});

test("max, min and equals budgets", () => {
  const budgets = { open: { median: { max: 50 } }, board: { fps: { min: 58 } }, echo: { reindex: { equals: 0 } } };
  assert.equal(judgeResult(result("open", 49), [], budgets).verdict, "ok");
  assert.equal(judgeResult(result("open", 51), [], budgets).verdict, "fail");
  assert.equal(judgeResult(result("board", 10, { extra: { fps: 60 } }), [], budgets).verdict, "ok");
  assert.equal(judgeResult(result("board", 10, { extra: { fps: 40 } }), [], budgets).verdict, "fail");
  assert.equal(judgeResult(result("echo", 1, { extra: { reindex: 0 } }), [], budgets).verdict, "ok");
  assert.equal(judgeResult(result("echo", 1, { extra: { reindex: 2 } }), [], budgets).verdict, "fail");
});

test("equals works on booleans and extra is read before the top level", () => {
  const budget = { typingSaved: { equals: true }, p95: { max: 100 } };
  const r = result("rapid", 10, { p95: 500, extra: { typingSaved: true, p95: 20 } });
  assert.equal(metricOf(r, "p95"), 20);
  assert.ok(checkBudget(r, budget).every((c) => c.state === "ok"));
  assert.equal(checkBudget(result("rapid", 10, { extra: { typingSaved: false } }), budget)[0].state, "fail");
});

test("a p95 budget checks the p95, not the median", () => {
  const budgets = { type: { p95: { max: 16 } } };
  assert.equal(judgeResult(result("type", 5, { p95: 20 }), [], budgets).verdict, "fail");
  assert.equal(judgeResult(result("type", 50, { p95: 10 }), [], budgets).verdict, "ok");
});

test("a new scenario with no baseline and no budget is new and never fails", () => {
  const row = judgeResult(result("mystery", 9999), [], { open: { median: { max: 50 } } });
  assert.equal(row.verdict, "new");
});

test("a note-only or missing metric does not fail", () => {
  const budgets = { heap: { idleMb: { note: "by hand" }, steady: { equals: true } } };
  const row = judgeResult(result("heap", 1), [], budgets);
  assert.equal(row.verdict, "new");
  assert.deepEqual(row.checks.map((c) => c.state), ["noted", "missing"]);
});

test("the newest result per scenario and env is picked from a folder", () => {
  const dir = mkdtempSync(join(tmpdir(), "compare-perf-"));
  try {
    writeFileSync(join(dir, "a.json"), JSON.stringify(result("open", 90, { date: "2026-12-01T09:00:00.000Z" })));
    writeFileSync(join(dir, "b.json"), JSON.stringify(result("open", 40, { date: "2026-12-02T09:00:00.000Z" })));
    writeFileSync(join(dir, "c.json"), JSON.stringify(result("palette", 20)));
    writeFileSync(join(dir, "d.json"), "not json");
    const picked = newestPerScenario(loadResults(dir));
    assert.deepEqual(picked.map((r) => [r.scenario, r.median]), [["open", 40], ["palette", 20]]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("a baseline file may be one result or { results }", () => {
  const one = result("open", 1);
  assert.equal(resultsOf(one).length, 1);
  assert.equal(resultsOf({ results: [one, result("rapid", 2)] }).length, 2);
  assert.equal(resultsOf({ nothing: true }).length, 0);
});

test("the table has the seven columns and a verdict per row", () => {
  const rows = [judgeResult(result("open", 60), [result("open", 40)], { open: { median: { max: 50 } } })];
  const lines = table(rows).split("\n");
  assert.ok(lines[0].includes("| Scenario | Env | Baseline | Now | Change | Budget | Verdict |"));
  assert.ok(lines[2].includes("+50.0%") && lines[2].endsWith("| fail |"));
});
