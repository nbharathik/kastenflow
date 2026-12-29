import type { Block, Inline } from "@kastenflow/web-viewer/render";
import { describe, expect, it } from "vitest";

import { readableDate } from "../../../lib/dates";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { stillOf } from "./database";
import type { StillContext, Thing } from "./registry";

/** Dates read as the machine's language writes them. */
const SECOND = readableDate("2026-10-02");
const FIFTH = readableDate("2026-10-05");

const YAML = `name: task
properties:
  - {key: status, type: select, options: [Todo, Done]}
  - {key: due, type: date}
  - {key: points, type: number}
  - {key: urgent, type: checkbox}
  - {key: about, type: relation}
views:
  - {name: Everything, type: table, columns: [status, due, points, urgent, about], sort: [{key: due, dir: desc}], calcs: {points: sum, due: earliest}}
  - {name: Open, type: table, columns: [points], filter: [{key: status, op: is_not, value: Done}]}
  - {name: Grouped, type: table, group_by: status, columns: [points], calcs: {points: sum}}
  - {name: Board, type: kanban, group_by: status}
  - {name: Few, type: list, columns: [points]}
  - {name: Days, type: calendar, date: due}
  - {name: Shares, type: chart, group_by: status}
  - {name: Months, type: chart, chart: line, group_by: due, color_by: status, measure: sum, value: points}
  - {name: Ring, type: chart, chart: ring, group_by: status}
  - {name: Lying, type: chart, chart: bar, group_by: status}
  - {name: Total, type: chart, chart: number, measure: sum, value: points}
`;

const note = (id: string, title: string, props: string) => `---\nid: ${id}\ntitle: ${title}\ntags: [task]\nprops:\n${props}---\nWhat it is about.\n`;
const FILES = {
  "tags/task.yaml": YAML,
  "library/a.md": note("01A", "Write intro", "  status: Todo\n  due: 2026-10-02\n  points: 3\n"),
  "library/b.md": note("01B", "Book flights", "  status: Done\n  due: 2026-10-05\n  points: 10\n  urgent: true\n  about: \"01A\"\n"),
  "library/c.md": note("01C", "Loose end", "  points: 1\n"),
};

const text = (nodes: readonly Inline[]): string => nodes.map((n) => ("children" in n ? text(n.children) : n.type === "mention" ? n.label : n.type === "break" ? " / " : "text" in n ? n.text : "")).join("");
const said = (block: Block): unknown => {
  if (block.type === "paragraph") return text(block.children);
  if (block.type === "list") return block.items.map((item) => item.children.map(said));
  return block.type === "table" ? [block.head, ...block.rows].map((row) => row.map(text)) : block.type;
};

async function view(part: string, tag = "task") {
  const client = new MemoryVault({ ...FILES });
  const ctx: StillContext = { client, notes: await client.list(), from: "library/page.md", theme: "light", today: "2026-10-23" };
  const thing: Thing = { target: { to: "tag", tag }, part, label: tag, lang: "", text: "" };
  const still = await stillOf(thing, ctx);
  return { ...still, said: (still.blocks ?? []).map(said) };
}

describe("a view of a database on paper", () => {
  it("is the view's table: its columns, order, values in words and calculations", async () => {
    const { title, said, blocks } = await view("Everything");
    expect(title).toBe("#task › Everything");
    expect(said).toEqual([
      [
        ["Title", "status", "due", "points", "urgent", "about"],
        ["Book flights", "Done", FIFTH, "10", "☑", "Write intro"],
        ["Write intro", "Todo", SECOND, "3", "☐", ""],
        ["Loose end", "", "", "1", "☐", ""],
        ["", "", `Earliest ${SECOND}`, "Sum 14", "", ""],
      ],
    ]);
    const table = blocks![0]!;
    expect(table.type === "table" && table.rows[0]![0]![0]).toMatchObject({ type: "mention", target: { to: "note", path: "library/b.md" } });
  });

  it("keeps the filters and says so, and the first view stands for a name it has not", async () => {
    const open = await view("open");
    expect(open.said).toEqual([[["Title", "points"], ["Loose end", "1"], ["Write intro", "3"]]]);
    expect(open.description).toBe("A table of the 2 notes tagged #task that pass its filters.");
    expect((await view("Gone")).title).toBe("#task › Everything");
  });

  it("writes groups with their counts and calculations", async () => {
    expect((await view("Grouped")).said).toEqual([
      [["Title", "points"], ["Todo (1)", "Sum 3"], ["Write intro", "3"], ["Done (1)", "Sum 10"], ["Book flights", "10"], ["No status (1)", "Sum 1"], ["Loose end", "1"], ["", "Sum 14"]],
    ]);
  });

  it("writes a board column by column, and a calendar by date", async () => {
    expect((await view("Board")).said).toEqual([
      "No status (1)",
      [["Loose end · points: 1 / What it is about."]],
      "Todo (1)",
      [[`Write intro · due: ${SECOND} · points: 3 / What it is about.`]],
      "Done (1)",
      [[`Book flights · due: ${FIFTH} · points: 10 · ✓ urgent · about: Write intro / What it is about.`]],
    ]);
    expect((await view("Days")).said).toEqual([[["Date", "Title"], [SECOND, "Write intro"], [FIFTH, "Book flights"]], "Without a date (1)", [["Loose end"]]]);
  });

  it("leaves out the properties a view hides", async () => {
    const list = JSON.stringify((await view("Few")).said);
    expect(list).toContain("points: 10");
    expect(list).not.toMatch(/due|status|about:|Done/);
  });

  it("says when there is no such database", async () => {
    expect((await view("", "paper")).description).toBe("There is no database called “#paper”.");
  });

  it("draws a chart with its colours written out, and says its numbers", async () => {
    const { picture, said, description } = await view("Shares");
    expect(description).toBe("A chart of the 3 notes tagged #task.");
    expect(said).toEqual([[["status", "Pages"], ["Todo", "1"], ["Done", "1"], ["No status", "1"]]]);
    const svg = new TextDecoder().decode(picture!.bytes);
    expect(svg).toContain("#0075de");
    expect(svg).toContain(">Todo<");
    expect(svg).not.toMatch(/class=|var\(|NaN/);
    for (const name of ["Months", "Ring", "Lying"]) {
      const other = new TextDecoder().decode((await view(name)).picture!.bytes);
      expect(other).not.toMatch(/class=|var\(|NaN/);
      expect(other).toContain("Done");
    }
  });

  it("says a chart of one number in words", async () => {
    const { picture, said } = await view("Total");
    expect(picture).toBeUndefined();
    expect(said).toEqual(["14 Sum of points"]);
  });
});
