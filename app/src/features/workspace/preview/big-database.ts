// A big tag database for checking the speed of its views in the browser
// preview: `?big=10000&tagged=3000` makes that many of the synthetic vault's
// notes rows of `#work`, with eight properties of different kinds, some with a
// picture, and a view of every kind. The rows follow `kasten dev-generate
// --tagged` (crates/kasten-core/src/generate/database.rs). Deterministic.

import { isoDay } from "../../../lib/dates";
import type { FormulaFill } from "../../../lib/vault/types";
import { bigVaultPath } from "./big-vault";
import type { MemoryVault } from "./memory-vault";

const STATUS = ["Todo", "Doing", "Waiting", "Done"];
const AREAS = ["Design", "Research", "Writing", "Building", "Testing"];

const WORK_TAG = `name: work
color: blue
properties:
  - {key: status, type: select, options: [Todo, Doing, Waiting, Done]}
  - {key: start, type: date}
  - {key: due, type: date}
  - {key: points, type: number}
  - {key: owner, type: text}
  - {key: areas, type: multi_select, options: [Design, Research, Writing, Building, Testing]}
  - {key: needs, type: relation}
  - {key: left, type: formula, formula: "days_until(due)"}
views:
  - {name: Table, type: table}
  - {name: Board, type: kanban, group_by: status, filter: [{key: points, op: lt, value: 60}]}
  - {name: List, type: list, columns: [status, due]}
  - {name: Gallery, type: gallery, preview: cover}
  - {name: Timeline, type: timeline, start: start, end: due, scale: month}
  - {name: Calendar, type: calendar, date: due}
`;

/** The database shown inside a page. */
const IN_A_PAGE = "---\nid: bigworkpage\ntitle: Work in a page\ntype: page\n---\nWhat we are at.\n\n![[tags/work.yaml#Table]]\n\nAnd what comes after.\n";

const two = (n: number) => String(n).padStart(2, "0");
/** Day `n` counted from 1 January 2026, in months of 28 days, over two years. */
const day = (n: number) => `${2026 + Math.floor((n % 672) / 336)}-${two(1 + (Math.floor((n % 672) / 28) % 12))}-${two(1 + (n % 28))}`;

/** The synthetic vault's files with `rows` of its `count` notes in the database, `pictures` of them with a cover. */
export function withDatabase(files: Record<string, string>, count: number, rows: number, pictures = Math.floor((rows * 2) / 15)): Record<string, string> {
  let state = 42;
  const below = (n: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
    return (state >>> 8) % n;
  };
  const out: Record<string, string> = { ...files, "tags/work.yaml": WORK_TAG, "library/work-in-a-page.md": IN_A_PAGE };
  const every = pictures > 0 ? Math.floor(rows / pictures) : 0;
  for (let row = 0; row < rows; row++) {
    const path = bigVaultPath(Math.floor((row * count) / rows));
    const start = below(640);
    const props = [
      "props:",
      `  status: ${STATUS[row % 4]}`,
      `  start: ${day(start)}`,
      `  due: ${day(start + 2 + below(30))}`,
      `  points: ${(row * 7) % 90}`,
      `  owner: Person ${below(41)}`,
      `  areas: [${AREAS[row % 5]}, ${AREAS[(row + 1 + (row % 3)) % 5]}]`,
      `  needs: [big${String(Math.floor((below(rows) * count) / rows)).padStart(6, "0")}]`,
    ];
    if (every > 0 && row % every === 0 && row / every < pictures) props.push(`cover: ${"../".repeat(path.split("/").length - 1)}assets/pic-${row / every}.png`);
    out[path] = out[path]!.replace("tags: [", "tags: [work, ").replace(/\n---\n/, `\n${props.join("\n")}\n---\n`);
  }
  return out;
}

/** How many rows `?tagged=N` asks for, if any: no more than the vault has notes. */
export function databaseSize(search: string, count: number): number {
  const n = Number(new URLSearchParams(search).get("tagged"));
  return Number.isFinite(n) && n > 0 ? Math.min(Math.floor(n), count) : 0;
}

/** The preview has no formula engine: the one formula of this database is worked out here, as the core would. */
export function answerFormulas(client: MemoryVault): void {
  client.tagFormulas = async (tag, today): Promise<FormulaFill> => {
    const values: FormulaFill["values"] = {};
    const now = Date.parse(today || isoDay(new Date()));
    if (tag.toLowerCase() !== "work") return { values, problems: {} };
    for (const note of await client.list()) {
      if (note.tags.includes("work")) values[note.path] = { left: Math.round((Date.parse(String(note.props.due)) - now) / 86_400_000) };
    }
    return { values, problems: {} };
  };
}
