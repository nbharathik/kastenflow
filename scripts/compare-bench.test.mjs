import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { collect, compare, formatTime, judge, only, programIn, table } from "./compare-bench.mjs";

function bench(root, name, run, median, id = name) {
  const dir = join(root, ...name.split("/"), run);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "estimates.json"), JSON.stringify({ mean: { point_estimate: median * 2 }, median: { point_estimate: median } }));
  writeFileSync(join(dir, "benchmark.json"), JSON.stringify({ full_id: id }));
}

/**
 * Two programs with known times: { bench: { saved: [times by round], now: [...] } }. A program that lacks a bench has no
 * times for it. `asked` gets what each start was asked for.
 */
function programs(times, asked = []) {
  const root = mkdtempSync(join(tmpdir(), "bench-"));
  const measure = (which, run, ids) => {
    asked.push([run, ids]);
    const round = Number(run.split("-")[1]) - 1;
    for (const [name, by] of Object.entries(times)) {
      if (by[which] && (!ids || ids.includes(name))) bench(root, name, run, by[which][round]);
    }
  };
  return { root, measure };
}

test("collect pairs the runs, and knows a bench by its own name", () => {
  const root = mkdtempSync(join(tmpdir(), "bench-"));
  bench(root, "read a note", "saved-1", 1000);
  bench(root, "read a note", "now-1", 1100);
  bench(root, "files/a_b", "now-1", 700, "files/a:b");
  bench(root, "files/gone", "saved-1", 5);
  assert.deepEqual(collect(root, "saved-1", "now-1"), [
    { name: "files/a_b", id: "files/a:b", base: null, current: 700 },
    { name: "read a note", id: "read a note", base: 1000, current: 1100 },
  ]);
  assert.deepEqual(collect(join(root, "nothing here"), "saved-1", "now-1"), []);
});

test("exactly the limit passes; faster never fails", () => {
  const rows = judge([
    { name: "a", base: 100, current: 120 },
    { name: "b", base: 100, current: 50 },
    { name: "c", base: 100, current: 120.1 },
  ]);
  assert.deepEqual(
    rows.map((r) => r.failed),
    [false, false, true],
  );
});

test("only what looks slower is measured again, and passes when it was the computer", () => {
  const asked = [];
  const { root, measure } = programs({ calm: { saved: [100], now: [101] }, busy: { saved: [100, 100], now: [190, 104] } }, asked);
  const { rows, again, added } = compare(root, measure);
  assert.deepEqual(rows.map((r) => [r.name, r.current, r.failed]), [["busy", 104, false], ["calm", 101, false]]);
  assert.deepEqual([again, added], [["busy"], []]);
  // The second round starts with the other program.
  assert.deepEqual(asked, [["saved-1", null], ["now-1", null], ["now-2", ["busy"]], ["saved-2", ["busy"]]]);
});

test("what is slower every time fails, with its best round in the table", () => {
  const { root, measure } = programs({ calm: { saved: [100], now: [80] }, slower: { saved: [100, 100, 90], now: [150, 125, 140] } });
  const { rows, again } = compare(root, measure);
  assert.deepEqual(again, ["slower"]);
  const text = table(rows);
  assert.match(text, /\| slower \| 100 ns \| 125 ns \| \+25\.0% \| FAIL \|\n\| calm \| 100 ns \| 80 ns \| -20\.0% \| ok \|$/);
  assert.equal(compare(root, measure, 25).rows.some((r) => r.failed), false, "with a higher limit it passes");
});

test("a bench the saved program lacks is named, and does not fail", () => {
  const { root, measure } = programs({ old: { saved: [100], now: [100] }, new: { now: [900] }, gone: { saved: [5] } });
  const { rows, added } = compare(root, measure);
  assert.deepEqual([rows.map((r) => r.name), added], [["old"], ["new"]]);
});

test("a program is asked for some of its benches by their exact names", () => {
  const pattern = new RegExp(only(["search (typing, batched)", "slow/2,050 commits"]));
  assert.ok(pattern.test("search (typing, batched)") && pattern.test("slow/2,050 commits"));
  assert.ok(!pattern.test("search (typing, batched) twice") && !pattern.test("very slow/2,050 commits"));
});

test("the program is found among what cargo says", () => {
  const said = [
    "not a message",
    JSON.stringify({ reason: "compiler-artifact", target: { kind: ["lib"], name: "kasten_core" }, executable: null }),
    JSON.stringify({ reason: "compiler-artifact", target: { kind: ["bench"], name: "core" }, executable: "/target/release/deps/core-1" }),
    JSON.stringify({ reason: "build-finished", success: true }),
  ];
  assert.equal(programIn(said.join("\n")), "/target/release/deps/core-1");
  assert.equal(programIn(said[0]), null);
});

test("times read in the unit that fits", () => {
  assert.equal(formatTime(500), "500 ns");
  assert.equal(formatTime(2_500_000), "2.50 ms");
  assert.equal(formatTime(3_000_000_000), "3.00 s");
});
