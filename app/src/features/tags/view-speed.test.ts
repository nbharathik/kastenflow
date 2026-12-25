// A long table stays quick: 5,000 rows filtered, sorted two ways and put in
// their groups.

import { expect, it } from "vitest";

import type { NoteMeta, TagSchema, TagView } from "../../lib/vault/types";
import { metaFor } from "../workspace/preview/note-meta";
import { applyView, columnsOf } from "./model";

const STATUS = ["Todo", "Doing", "Waiting", "Done"];
const schema: TagSchema = {
  name: "task",
  color: null,
  path: "tags/task.yaml",
  properties: [
    { key: "status", type: "select", options: STATUS },
    { key: "due", type: "date", options: [] },
    { key: "points", type: "number", options: [] },
    { key: "owner", type: "text", options: [] },
  ],
  views: [],
};
const base = metaFor("a.md", "", 0);
const notes: NoteMeta[] = Array.from({ length: 5000 }, (_, i) => ({
  ...base,
  path: `library/n${i}.md`,
  id: `N${i}`,
  title: `Page ${(i * 7919) % 5000} about something`,
  tags: ["task"],
  props: { status: STATUS[i % 4]!, due: `2026-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`, points: i % 97, owner: `Person ${i % 41}` },
}));

/** The quickest of a few goes, in time spent working: what else the machine does is left out. */
function quickest(run: () => void): number {
  let best = Infinity;
  for (let i = 0; i < 12; i++) {
    const from = process.cpuUsage();
    run();
    const { user, system } = process.cpuUsage(from);
    best = Math.min(best, (user + system) / 1000);
  }
  return best;
}

const VIEWS: [string, Partial<TagView>][] = [
  ["by title", {}],
  ["by text and by day", { sort: [{ key: "owner", dir: "asc" }, { key: "due", dir: "desc" }], filter: [{ key: "points", op: "gte", value: 0 }, { key: "due", op: "after", value: "2025-12-31" }] }],
  ["by a number", { sort: [{ key: "points", dir: "desc" }], filter: [{ key: "status", op: "not_empty" }] }],
];

it.each(VIEWS)("5,000 rows %s in under 50 ms", (_, view) => {
  let rows = 0;
  const took = quickest(() => {
    const shown = applyView(notes, { name: "V", type: "table", ...view }, schema, { today: "2026-10-01", weekStart: 1 });
    rows = columnsOf(shown, schema.properties[0]!).reduce((n, c) => n + c.notes.length, 0);
  });
  expect(rows).toBe(5000);
  expect(took, `${took.toFixed(1)} ms`).toBeLessThan(50);
});
