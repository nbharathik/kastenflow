import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { checkReport, checkWindow, latestReports } from "./bench-limits.mjs";

const report = (scenario, more = {}) => ({ scenario, date: "2026-12-20T10:00:00.000Z", runs: 10, median: 40, seen: { emptyMs: 0, shift: 0, updates: 1 }, extra: {}, ...more });
const good = [report("open"), report("kept"), report("back", { extra: { undone: 5, rounds: 5 } }), report("heading", { extra: { restored: true } })];

function folder(reports) {
  const dir = mkdtempSync(join(tmpdir(), "window-bench-"));
  reports.forEach((r, i) => writeFileSync(join(dir, `${i}.json`), JSON.stringify(r)));
  return dir;
}

const failedIn = (r) => checkReport(r).filter((row) => row.failed).map((row) => row.name);

test("exactly the limit passes, a little more fails", () => {
  assert.deepEqual(failedIn(report("kept", { median: 50, seen: { emptyMs: 0, shift: 0.02, updates: 5 } })), []);
  assert.deepEqual(failedIn(report("kept", { median: 50.1, seen: { emptyMs: 0.1, shift: 0.021, updates: 6 } })), ["median (ms)", "empty page (ms)", "layout shift", "editor updates"]);
});

test("a slow opening is no failure by itself: its time has no fixed limit, its counts have", () => {
  assert.deepEqual(failedIn(report("open", { median: 5000 })), []);
  assert.deepEqual(failedIn(report("open", { seen: { emptyMs: 0, shift: 0, updates: 205 } })), ["editor updates"]);
});

test("a report without the numbers, or without a run, does not pass", () => {
  assert.equal(failedIn(report("kept", { seen: undefined })).length, 3);
  assert.deepEqual(failedIn(report("kept", { runs: 0 })), ["runs"]);
});

test("undo that did not come back fails", () => {
  assert.deepEqual(failedIn(report("back", { extra: { undone: 4, rounds: 5 } })), ["undo"]);
  assert.deepEqual(failedIn(report("heading", { extra: { restored: false } })), ["undo"]);
});

test("the latest report of a scenario counts, and one without limits is left alone", () => {
  const dir = folder([report("kept", { median: 900, date: "2026-12-19T10:00:00.000Z" }), ...good, report("rapid", { median: 900 })]);
  writeFileSync(join(dir, "half.json"), "{");
  assert.equal(latestReports(dir).length, 5);
  assert.equal(checkWindow(dir).code, 0);
});

test("a broken limit fails, and a scenario that was not run is named", () => {
  assert.equal(checkWindow(folder([...good.slice(1), report("open", { seen: { emptyMs: 12, shift: 0, updates: 1 } })])).code, 1);
  const { code, text } = checkWindow(folder([report("kept")]));
  assert.equal(code, 2);
  assert.match(text, /Not run: open, back, heading/);
  assert.equal(checkWindow(join(tmpdir(), "no such folder")).code, 2);
});
