// The text a program is given: from the cells of a page's table and the rows of a tag to CSV, and back as `rows()` reads it.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import type { FormulaFill, NoteMeta, TagSchema } from "../../../lib/vault/types";
import { askedInputs, freshInputName, missingInputs } from "./asked";
import { csvOf, MOST_ROWS, readCsv, sameTable } from "./csv";
import { plainCell, tablesIn } from "./page-tables";
import { findTable, sourceOf, tableCsv, tagCsv } from "./sources";

/** `rows()` as the program's own library has it. */
const RUNNER = readFileSync(join(import.meta.dirname, "../../../../../packages/animation/runner/charts.js"), "utf8");
const rowsOf = new Function(`return ${/A\.rowsOf = (\(source\) => \{[^]*?\n {2}\});/.exec(RUNNER)![1]!}`)() as (text: string) => Record<string, unknown>[];

const ODD = ["a, b", 'say "hi"', '"', "two\nlines", "tab\tin", "x | y", "'=1+1", "漢字 🙂", "", "- 3"];

describe("cells as CSV", () => {
  it("come back whole, in a program as here", () => {
    const { value, cut } = csvOf(["name", "odd, name"], ODD.map((cell, i) => [`r${i}`, cell]));
    expect(cut).toBeNull();
    expect(readCsv(value).slice(1).map((row) => row[1])).toEqual(ODD);
    expect(rowsOf(value).map((row) => row["odd, name"])).toEqual(ODD);
  });
  it("have a name for every column, and numbers that count", () => {
    const { value } = csvOf(["", "sum", "sum"], [["a", "1.5", "-2"], ["short"]]);
    expect(rowsOf(value)).toEqual([
      { "Column 1": "a", sum: 1.5, "sum 2": -2 },
      { "Column 1": "short", sum: "", "sum 2": "" },
    ]);
  });
  it("say plainly when a table is too long", () => {
    const { value, cut } = csvOf(["n"], Array.from({ length: MOST_ROWS + 5 }, (_, i) => [String(i)]));
    expect(rowsOf(value)).toHaveLength(MOST_ROWS);
    expect(cut).toBe("Only the first 1,000 of 1,005 rows are taken.");
    expect(csvOf(["n"], Array.from({ length: 10 }, () => ["x".repeat(50_000)])).cut).toMatch(/first 3 of 10/);
  });
  it("are the same table however the lines end", () => {
    expect(sameTable("a,b\r\n1,2\r\n", 'a,b\n"1",2')).toBe(true);
    expect(sameTable("a,b\n1,2", "a,b\n1,3")).toBe(false);
  });
});

const PAGE = [
  "---", "title: x", "---",
  "| before | any |", "|---|--:|", "| 1 | 2 |", "",
  "## The **numbers**", "```", "| in | code |", "|---|---|", "| 1 | 2 |", "```",
  "| Month | Sum | Note |", "| :-- | --: | --- |",
  "| **Jan** | `1 | 2` | no |",
  "| [Feb](https://example.com) | 3\\|4 | a<br>b |",
  "| [[projects/x|March]] | `a \\| <b>` | <span style=\"color: red\">==red==</span> &amp; \\*so\\* |",
  "| April |", "- a list", "",
  "> [!note]", "> | q | r |", "> |---|---|", "> | 5 | 6 |",
].join("\n");

describe("the tables of a page", () => {
  it("are found with their heading, and what is in code is none", () => {
    expect(tablesIn(PAGE).map(({ index, heading, header }) => [index, heading, header])).toEqual([
      [0, undefined, ["before", "any"]],
      [1, "The numbers", ["Month", "Sum", "Note"]],
      [2, "The numbers", ["q", "r"]],
    ]);
  });
  it("say what the page shows, without marks", () => {
    const { rows } = tablesIn(PAGE)[1]!;
    expect(rows[1]).toEqual(["Feb", "3|4", "a\nb"]);
    expect(rows[3]).toEqual(["April", "", ""]);
    expect(rows).toHaveLength(4);
    expect(plainCell("`a | <b>`")).toBe("a | <b>");
    expect(plainCell('<span style="color: red">==red==</span> &amp; \\*so\\*')).toBe("red & *so*");
    expect(plainCell("a < b and 1 > 0")).toBe("a < b and 1 > 0");
  });
  it("are found again when others come and go", () => {
    const table = (index: number, heading: string | undefined, ...header: string[]) => ({ index, heading, header, rows: [] });
    const source = { kind: "table", page: "p", index: 1, heading: "Sales" } as const;
    // Another table came before it, also under the same heading.
    expect(findTable([table(0, "Sales", "x"), table(1, "Other", "month", "sum"), table(2, "Sales", "month", "sum")], source, "month,sum\n1,2")?.index).toBe(2);
    // A column was added.
    expect(findTable([table(3, "Sales", "month", "sum", "tax")], source, "month,sum")?.index).toBe(3);
    // The heading was renamed.
    expect(findTable([table(0, "A", "x"), table(1, "Income", "month", "sum")], source, "month,sum")?.index).toBe(1);
    // It is gone; what stands in its place is something else.
    expect(findTable([table(0, "A", "x"), table(1, "B", "y")], source, "month,sum")).toBeNull();
  });
});

const note = (id: string, title: string, props: Record<string, unknown>, tags = ["paper"]) => ({ id, path: `library/${id}.md`, title, kind: "page", tags, props, modified: 1, created: null, updated: null, project: null }) as unknown as NoteMeta;

describe("the rows of a tag", () => {
  const notes = [
    note("b", "Zeta, a", { year: 2020, about: ["a"], done: true, link: null }),
    note("a", "Alpha", { year: 1999.5, topics: ["x", "y"], day: "2026-01-02" }),
    note("c", "Other", {}, []),
  ];
  const property = (key: string, type: string) => ({ key, type, options: [] });
  const schema = { name: "Paper", color: null, views: [], path: "tags/paper.yaml", properties: ["year:number", "about:relation", "topics:multi_select", "day:date", "done:checkbox", "age:formula"].map((p) => property(...(p.split(":") as [string, string]))) } as TagSchema;
  const client = (schemas: TagSchema[], fill: () => Promise<FormulaFill>) => ({ list: async () => notes, read: async () => Promise.reject(new Error("no")), tagSchemas: async () => schemas, tagFormulas: fill });
  it("are their titles and properties, relations by title and formulas worked out", async () => {
    const fill = { values: { "library/a.md": { age: 1234.5 }, "library/b.md": { age: 0.1 + 0.2 } }, problems: {} };
    const csv = await tagCsv(client([schema], async () => fill), "paper");
    expect(readCsv(csv!.value)).toEqual([
      ["Title", "year", "about", "topics", "day", "done", "age"],
      ["Alpha", "1999.5", "", "x, y", "2026-01-02", "No", "1234.5"],
      ["Zeta, a", "2020", "Alpha", "", "", "Yes", "0.3"],
    ]);
  });
  it("fail rather than come without their formulas, and are null where there is no such tag", async () => {
    const broken = client([schema], async () => Promise.reject(new Error("busy")));
    await expect(tagCsv(broken, "paper")).rejects.toThrow("busy");
    expect(await tagCsv(broken, "nothing")).toBeNull();
  });
});

describe("what a program asks for", () => {
  it("is read from its text", () => {
    const code = 'const d = rows("sales"); // rows("not")\npicture(\'photo\'); input("speed", 2); input(`who`); text(inputs.note + inputs["more"]); inputs.map(x); obj.rows("no"); text("// rows"); Rows("big")';
    expect(askedInputs(code)).toEqual([
      { name: "sales", kind: "table" },
      { name: "photo", kind: "picture" },
      { name: "speed", kind: "number" },
      { name: "who", kind: "text" },
      { name: "note", kind: "text" },
      { name: "more", kind: "text" },
      { name: "big", kind: "table" },
    ]);
    expect(missingInputs('rows("a"); rows("b")', [{ name: "a", kind: "table", value: "" }])).toEqual([{ name: "b", kind: "table" }]);
  });
  it("gets names a program can use", () => {
    expect(freshInputName("Sales by Month", [])).toBe("salesByMonth");
    expect(freshInputName("2026", ["data2026"])).toBe("data20262");
    expect(freshInputName("", [])).toBe("data");
  });
});

it("leaves a source it does not understand alone", () => {
  const input = { name: "a", kind: "table", value: "x" } as const;
  expect(sourceOf({ ...input, from: { kind: "later" } as never })).toBeNull();
  expect(sourceOf({ ...input, from: { kind: "table", page: "p", index: -1 } })).toBeNull();
  expect(sourceOf({ ...input, from: { kind: "tag", tag: "x" } })).toEqual({ kind: "tag", tag: "x" });
  expect(tableCsv({ header: ["a"], rows: [["1"]] }).value).toBe("a\n1");
});
