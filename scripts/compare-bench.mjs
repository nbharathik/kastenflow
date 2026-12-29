// Measures the core's benches with two programs on this computer, the saved one and this commit's, and fails when a
// bench got really slower.
//
//   node scripts/compare-bench.mjs [--saved target/bench-saved] [--limit 20] [--save] [--always]
//
// The program is saved, not its numbers. GitHub gives every run another computer, and one and the same commit took 1.80
// to 5.90 ms for a search, from night to night: no limit tells that from a slower program. Two programs on one computer
// can be compared.
//
// What looks slower than the limit is measured again with both, three times at most, and fails only when it is slower
// every time. Other work on the computer slows a bench down now and then, a slower program does it always.
//
// With no saved program, or with `--save`, this commit's is saved and nothing is compared. It also takes the place of
// the saved one when a run passed and has benches the saved one lacks. Then GITHUB_OUTPUT gets `saved=true`. Two
// programs that are the same are measured only with `--always`.
//
// Criterion keeps each run of a bench in <group>/<bench>/<run name>/estimates.json. The median is compared: it moves
// less than the mean when a computer is noisy. With GITHUB_STEP_SUMMARY set, the table is added to the job summary too.
//
//   node scripts/compare-bench.mjs --window [results-dir]      (default: dev/perf/results)
//
// holds the latest reports of the window's bench against fixed limits instead (bench-limits.mjs).

import { spawnSync } from "node:child_process";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { extname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { checkWindow } from "./bench-limits.mjs";

/** A bench may get this many percent slower before the job fails. */
export const LIMIT_PERCENT = 20;

/** How often a bench is measured before it counts as slower. */
export const ROUNDS = 3;

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** The median time of one run in nanoseconds, or null when the file has none. */
export function readEstimate(path) {
  const json = readJson(path);
  const value = (json?.median ?? json?.mean)?.point_estimate;
  return Number.isFinite(value) ? value : null;
}

/** The benches under `root` with the run `current`: [{ name, id, base, current }], `base` null without the other run. */
export function collect(root, baseline, current) {
  const found = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir)) {
      const path = join(dir, entry);
      if (entry === "report" || !statSync(path).isDirectory()) continue;
      const now = readEstimate(join(path, current, "estimates.json"));
      if (now === null) {
        walk(path);
        continue;
      }
      const name = relative(root, path).split(sep).join("/");
      // A folder's name lacks what a file's name may not have. The bench is asked for by its own.
      const id = readJson(join(path, current, "benchmark.json"))?.full_id ?? name;
      found.push({ name, id, base: readEstimate(join(path, baseline, "estimates.json")), current: now });
    }
  };
  if (existsSync(root)) walk(root);
  return found.sort((a, b) => a.name.localeCompare(b.name));
}

/** Adds the change in percent and whether it is over the limit. */
export function judge(rows, limit = LIMIT_PERCENT) {
  return rows.map((row) => {
    // Rounded, so that exactly the limit does not fail over the last digit of a division.
    const change = row.base > 0 ? Math.round((row.current / row.base - 1) * 1e6) / 1e4 : 0;
    return { ...row, change, failed: change > limit };
  });
}

/**
 * Compares both programs: `measure(which, run, ids)` lets the one of them, "saved" or "now", keep its numbers under
 * `root` as `run`, of all benches or of those in `ids`. Gives { rows, added, again }: each bench at its best round, the
 * benches the saved program lacks, and those that were measured more than once.
 */
export function compare(root, measure, limit = LIMIT_PERCENT) {
  const best = new Map();
  const again = new Set();
  let added = [];
  let ids = null;
  for (let round = 1; round <= ROUNDS; round++) {
    // By turns, so that a computer that gets slower is not always held against the same one.
    for (const which of round % 2 === 1 ? ["saved", "now"] : ["now", "saved"]) measure(which, `${which}-${round}`, ids);
    const rows = collect(root, `saved-${round}`, `now-${round}`);
    if (round === 1) added = rows.filter((row) => row.base === null).map((row) => row.name);
    for (const row of judge(rows.filter((one) => one.base !== null), limit)) {
      const known = best.get(row.name);
      if (!known || row.change < known.change) best.set(row.name, row);
    }
    const slow = [...best.values()].filter((row) => row.failed);
    if (slow.length === 0) break;
    ids = slow.map((row) => row.id);
    if (round < ROUNDS) for (const row of slow) again.add(row.name);
  }
  return { rows: [...best.values()], added, again: [...again] };
}

export function formatTime(ns) {
  if (ns >= 1e9) return `${(ns / 1e9).toFixed(2)} s`;
  if (ns >= 1e6) return `${(ns / 1e6).toFixed(2)} ms`;
  if (ns >= 1e3) return `${(ns / 1e3).toFixed(2)} µs`;
  return `${ns.toFixed(0)} ns`;
}

/** A Markdown table, the slowest changes first. */
export function table(rows, limit = LIMIT_PERCENT) {
  const lines = [`| Bench | Saved | Now | Change | Limit ${limit}% |`, "|---|---:|---:|---:|:---:|"];
  for (const row of [...rows].sort((a, b) => b.change - a.change)) {
    const sign = row.change > 0 ? "+" : "";
    lines.push(`| ${row.name} | ${formatTime(row.base)} | ${formatTime(row.current)} | ${sign}${row.change.toFixed(1)}% | ${row.failed ? "FAIL" : "ok"} |`);
  }
  return lines.join("\n");
}

/** The program among the messages of `cargo bench --no-run`, or null. */
export function programIn(messages) {
  for (const line of messages.split("\n")) {
    if (!line.startsWith("{")) continue;
    const message = JSON.parse(line);
    if (message.reason === "compiler-artifact" && message.target.kind.includes("bench") && message.executable) return message.executable;
  }
  return null;
}

/** The pattern that asks a Criterion program for these benches and no others. */
export function only(ids) {
  return `^(?:${ids.map((id) => id.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")).join("|")})$`;
}

const repo = resolve(fileURLToPath(new URL("..", import.meta.url)));

function build() {
  // `--bench core` is the Criterion file: the crate's unit tests have a runner of their own.
  const args = ["bench", "-p", "kasten-core", "--locked", "--bench", "core", "--no-run", "--message-format", "json-render-diagnostics"];
  const out = spawnSync("cargo", args, { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 1 << 28 });
  const program = out.status === 0 ? programIn(out.stdout) : null;
  if (!program) throw new Error("The benches do not build.");
  return program;
}

/** Compares the two programs, each with example vaults of its own: a later version may keep them in another way. */
function measureBoth(programs, limit) {
  const root = join(repo, "target/bench-both");
  rmSync(root, { recursive: true, force: true });
  const temp = mkdtempSync(join(tmpdir(), "kasten-both-"));
  const measure = (which, run, ids) => {
    const dir = join(temp, which);
    mkdirSync(dir, { recursive: true });
    const args = ["--bench", "--noplot", "--warm-up-time", "1", "--measurement-time", "3", "--save-baseline", run, ...(ids ? [only(ids)] : [])];
    const env = { ...process.env, CRITERION_HOME: root, TMPDIR: dir, TMP: dir, TEMP: dir };
    const out = spawnSync(programs[which], args, { cwd: join(repo, "crates/kasten-core"), env, stdio: "inherit" });
    if (out.status !== 0) throw Object.assign(new Error(`The program stopped (${out.error?.message ?? out.signal ?? out.status}).`), { which });
  };
  try {
    return compare(root, measure, limit);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

function say(text, title = "Bench") {
  console.log(`\n${text}`);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ${title}\n\n${text}\n`);
}

function parse(argv) {
  const options = { saved: join(repo, "target/bench-saved"), limit: LIMIT_PERCENT, save: false, always: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--saved") options.saved = resolve(argv[++i]);
    else if (argv[i] === "--limit") options.limit = Number(argv[++i]);
    else if (argv[i] === "--save") options.save = true;
    else if (argv[i] === "--always") options.always = true;
    else throw new Error(`What is ${argv[i]}?`);
  }
  if (!(options.limit > 0)) throw new Error("--limit needs a number of percent.");
  return options;
}

/** Does what the head of this file says, and gives the code to end with. */
function main(argv) {
  if (argv[0] === "--window") {
    const { text, code } = checkWindow(argv[1] ?? "dev/perf/results");
    say(text, "Window bench");
    return code;
  }
  const options = parse(argv);
  const now = build();
  const saved = join(options.saved, `core${extname(now)}`);
  const save = () => {
    mkdirSync(options.saved, { recursive: true });
    copyFileSync(now, saved);
    if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "saved=true\n");
  };
  if (options.save || !existsSync(saved)) {
    save();
    say("This commit's program is saved. The next runs are held against it.");
    return 0;
  }
  if (!options.always && readFileSync(saved).equals(readFileSync(now))) {
    say("This commit's program is the saved one, byte for byte: nothing to measure.");
    return 0;
  }

  let result;
  try {
    result = measureBoth({ saved, now }, options.limit);
  } catch (error) {
    if (error.which !== "saved") throw error;
    save();
    console.log("::warning::The saved bench program does not run any more.");
    say(`The saved program does not run any more. This commit's takes its place, and nothing was compared. ${error.message}`);
    return 0;
  }

  const { rows, added, again } = result;
  const failed = rows.filter((row) => row.failed).length;
  const said = [
    failed === 0
      ? `None of ${rows.length} benches is more than ${options.limit}% slower than with the saved program.`
      : `${failed} of ${rows.length} benches are more than ${options.limit}% slower than with the saved program, in each of ${ROUNDS} rounds.`,
  ];
  if (again.length > 0) said.push(`Measured more than once: ${again.join("; ")}.`);
  if (added.length > 0) said.push(`Not in the saved program: ${added.join("; ")}.`);
  if (added.length > 0 && failed === 0) save();
  say(`${table(rows, options.limit)}\n\n${said.join("\n")}`);
  return failed === 0 ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = main(process.argv.slice(2));
