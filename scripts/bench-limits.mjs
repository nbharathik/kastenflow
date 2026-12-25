// The fixed limits of the window's own bench (app/src/dev/bench), and what holds
// its saved reports against them. `compare-bench.mjs --window` runs it.
//
// Counts (how long a page stood empty, what jumped, how often the editor was
// updated) are strict: the worst of all runs is compared, since a busy computer
// does not change them. Times swing with the computer, so there the median counts.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** What an opening may show, whatever the page's length. */
const CALM = { emptyMs: 0, shift: 0.02, updates: 5 };

/** By scenario: the median in ms, the worst that was seen, and what `extra` must say. */
export const WINDOW_LIMITS = {
  open: { seen: CALM },
  kept: { medianMs: 50, seen: CALM },
  back: { seen: { emptyMs: 0, shift: 0.02 }, extra: (extra) => (extra.undone === extra.rounds ? null : `undo came back in ${extra.undone} of ${extra.rounds} rounds`) },
  // One update for the letter and one for what follows it (a mark, a menu), in a page of any length.
  heading: { seen: { updates: 2 }, extra: (extra) => (extra.restored ? null : "undo did not take the letters back") },
};

/** The latest report of each scenario in a results folder: [{ file, report }]. Unreadable files are left out. */
export function latestReports(dir) {
  if (!existsSync(dir)) return [];
  const latest = new Map();
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".json"))) {
    let report;
    try {
      report = JSON.parse(readFileSync(join(dir, file), "utf8"));
    } catch {
      continue;
    }
    if (typeof report?.scenario !== "string") continue;
    const known = latest.get(report.scenario);
    if (!known || String(report.date) > String(known.report.date)) latest.set(report.scenario, { file, report });
  }
  return [...latest.values()].sort((a, b) => a.report.scenario.localeCompare(b.report.scenario));
}

const NAMES = { emptyMs: "empty page (ms)", shift: "layout shift", updates: "editor updates" };

/** Each limit of one report: [{ scenario, name, value, limit, failed }]. A report that lacks a number fails for it. */
export function checkReport(report, limits = WINDOW_LIMITS) {
  const limit = Object.hasOwn(limits, report.scenario) ? limits[report.scenario] : null;
  if (!limit) return [];
  const row = (name, value, most) => ({ scenario: report.scenario, name, value: value ?? null, limit: most, failed: !(value <= most) });
  if (!(report.runs > 0)) return [{ ...row("runs", report.runs ?? 0, "at least 1"), failed: true }];
  const rows = [];
  if (limit.medianMs !== undefined) rows.push(row("median (ms)", report.median, limit.medianMs));
  for (const [key, most] of Object.entries(limit.seen ?? {})) rows.push(row(NAMES[key], report.seen?.[key], most));
  if (limit.extra) {
    const problem = limit.extra(report.extra ?? {});
    rows.push({ scenario: report.scenario, name: "undo", value: problem ?? "as it was", limit: "as it was", failed: problem !== null });
  }
  return rows;
}

export function windowTable(rows) {
  const lines = ["| Scenario | What | Now | Limit | |", "|---|---|---:|---:|:---:|"];
  for (const row of rows) lines.push(`| ${row.scenario} | ${row.name} | ${row.value ?? "missing"} | ${row.limit} | ${row.failed ? "FAIL" : "ok"} |`);
  return lines.join("\n");
}

/** The whole check of a results folder: what to print, and the exit code (2: nothing to check, or a scenario that was not run). */
export function checkWindow(dir, limits = WINDOW_LIMITS) {
  const reports = latestReports(dir);
  const rows = reports.flatMap(({ report }) => checkReport(report, limits));
  if (rows.length === 0) return { text: `No reports of the window's bench in ${dir}.`, code: 2 };
  const missing = Object.keys(limits).filter((name) => !reports.some(({ report }) => report.scenario === name));
  const failed = rows.filter((row) => row.failed).length;
  const said = [failed === 0 ? `All ${rows.length} limits are kept.` : `${failed} of ${rows.length} limits are broken.`];
  if (missing.length > 0) said.push(`Not run: ${missing.join(", ")}.`);
  return { text: `${windowTable(rows)}\n\n${said.join("\n")}\n`, code: failed > 0 ? 1 : missing.length > 0 ? 2 : 0 };
}
