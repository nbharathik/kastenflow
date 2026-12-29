// What only the window needs of the model: moving parts, figures, days, the
// values behind the names, and a widget as plain words.

import { describe, expect, test } from "vitest";

import { addPart, change, movePart, removePart } from "./change";
import { plain } from "./plain";
import { read } from "./read";
import { filled, keyOf, results } from "./results";
import { figure } from "./sums";
import { cells, cellsLine, daysLine, daysOf, num, optionOf, pick, secondsOf, yes } from "./table";
import type { Value } from "./types";
import { amountOf, dayAt, dayNumber, numberOf } from "./values";

const TODAY = "2026-12-20";
const part = (source: string) => read(source).part!;

describe("numbers as people write them", () => {
  test.each([
    ["1,250.5", 1250.5],
    ["1.250,5", 1250.5],
    ["1 250", 1250],
    ["1\u202f250,5", 1250.5],
    ["1'250", 1250],
    ["1,250", 1250],
    ["1.250", 1.25],
    ["3,5", 3.5],
    ["0,125", 0.125],
    ["1,250,000", 1250000],
    ["1.250.000", 1250000],
    ["€ 12", 12],
    ["-€5", -5],
    ["12 €", 12],
    ["3.5 %", 3.5],
    ["1e3", 1000],
    ["−4", -4],
    [".5", 0.5],
    ["-0", 0],
  ])("%s", (text, value) => expect(numberOf(text)).toBe(value));

  test.each(["", "abc", "2026-12-31", "1.2.3", "12,34,56", "3 of 8", "1 25", "1e999", "-", "€", "Infinity", "NaN"])("“%s” is none", (text) => expect(numberOf(text)).toBeUndefined());

  test("a unit after it", () => {
    expect(amountOf("12 pages")).toEqual({ value: 12, unit: "pages" });
    expect(amountOf("70kg")).toEqual({ value: 70, unit: "kg" });
    expect(amountOf("€250,000")).toEqual({ value: 250000, unit: "€" });
  });
});

describe("settings", () => {
  test("defaults, and what is none of the options", () => {
    const list = part("list: Due\nlimit: 5000\nwhen: Someday\nshow: Pages");
    expect(num(list, "limit")).toBe(100);
    expect(pick(list, "when")).toBe("any");
    expect(pick(list, "show")).toBe("pages");
    expect(num(part("slider: A"), "max")).toBe(100);
    expect(num(part("counter: A"), "goal")).toBeUndefined();
    expect(yes(part("clock"), "date")).toBe(true);
    expect(yes(part("clock\ndate: No"), "date")).toBe(false);
  });

  test("cells keep a bar inside them", () => {
    expect(cells("a \\| b | c |")).toEqual(["a | b", "c", ""]);
    expect(cells(cellsLine(["a | b", "", "c\nd"]))).toEqual(["a | b", "", "c d"]);
  });

  test("options", () => {
    expect(optionOf("Mile = 1.609")).toEqual({ label: "Mile", value: 1.609 });
    expect(optionOf("Tokyo = Asia/Tokyo")).toEqual({ label: "Tokyo", value: "Asia/Tokyo" });
    expect(optionOf("Small")).toEqual({ label: "Small", value: "Small" });
  });

  test("lengths of time", () => {
    expect(["25m", "1h 30m", "90s", "25", "1.5 hours", "25:00", "1:00:00", "5 months", "", "0m"].map(secondsOf)).toEqual([1500, 5400, 90, 1500, 5400, 1500, 3600, null, null, null]);
  });
});

describe("days", () => {
  test("sorted, each once, only those there are", () => {
    expect(daysOf("2026-12-07, 2026-12-01..2026-12-03, 2026-12-02, 2026-02-30, soon")).toEqual(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-07"]);
    expect(daysOf("2024-02-28..2024-03-01")).toEqual(["2024-02-28", "2024-02-29", "2024-03-01"]);
  });

  test("as a line and back", () => {
    expect(daysLine(["2026-12-07", "2026-12-02", "2026-12-01", "2026-12-03", "2026-12-08"])).toBe("2026-12-01..2026-12-03, 2026-12-07, 2026-12-08");
    const first = dayNumber("2026-01-01")!;
    const many = Array.from({ length: 300 }, (_, n) => dayAt(first + n));
    expect(daysLine(many)).toHaveLength(22);
    expect(daysOf(daysLine(many))).toEqual(many);
  });

  test("a range across the ages does not hang", () => expect(daysOf("0001-01-01..9999-12-31").length).toBeLessThan(30_000));
});

describe("parts", () => {
  const source = "box: A\r\n# first\r\n- counter: B\r\n  value: 1\r\n- box: C\r\n  - counter: D\r\n    value: 2";

  test("one is put in, set in as those before it", () => {
    expect(addPart(source, [], "slider: E\nmax: 5")).toBe(`${source}\r\n- slider: E\r\n  max: 5`);
    expect(addPart(source, [1], "box: F\n- text: G")).toBe(`${source}\r\n  - box: F\r\n    - text: G`);
    expect(addPart("box\n- box: Empty\n- text: Last\n", [0], "text: In")).toBe("box\n- box: Empty\n  - text: In\n- text: Last\n");
  });

  test("none can end the block, and none goes into a part that holds none", () => {
    expect(addPart("box\n- text: A\n", [], "text: B\n```\nmore: C")).toBe("box\n- text: A\n- text: B\n  more: C\n");
    expect(addPart(source, [0], "text: B")).toBe(source);
  });

  test("taken out with all it holds", () => {
    expect(removePart(source, [1])).toBe("box: A\r\n# first\r\n- counter: B\r\n  value: 1");
    expect(removePart(source, [0])).toBe("box: A\r\n# first\r\n- box: C\r\n  - counter: D\r\n    value: 2");
    for (const path of [[], [5], [1, 3]]) expect(removePart(source, path)).toBe(source);
  });

  test("changes places, there and back", () => {
    const moved = movePart(source, [0], 1);
    expect(moved).toBe("box: A\r\n# first\r\n- box: C\r\n  - counter: D\r\n    value: 2\r\n- counter: B\r\n  value: 1");
    expect(movePart(moved, [1], -1)).toBe(source);
    expect(movePart(source, [0], -1)).toBe(source);
    expect(movePart(source, [1], 1)).toBe(source);
  });

  test("parts that begin in other columns stay beside one another", () => {
    const after = part(movePart("box\n  - text: A\n    size: large\n- text: B", [0], 1));
    expect(after.parts.map((one) => [one.title, one.settings.length])).toEqual([["B", 0], ["A", 1]]);
  });

  test("a value cannot leave its line", () => {
    const after = change("counter: A\nvalue: 1", [], { unit: "x\u2028- counter: B\n```\r\n", "bad\nkey": "1" });
    expect(after.split("\n")).toHaveLength(3);
    expect(part(after).parts).toEqual([]);
  });
});

describe("figure", () => {
  test.each<[Value, Parameters<typeof figure>[1], string]>([
    [1251.558, { unit: "€", decimals: 2, locale: "en" }, "€1,251.56"],
    [1251.558, { unit: "€", decimals: 2, locale: "de" }, "1.251,56\u00a0€"],
    [12, { unit: "€", locale: "en" }, "€12"],
    [12.5, { unit: "$", locale: "en-US" }, "$12.50"],
    [1250.5, { unit: "km", locale: "en" }, "1,250.5\u202fkm"],
    [35, { unit: "%", locale: "en" }, "35%"],
    [2 / 3, { locale: "en" }, "0.67"],
    [0.001234, { locale: "en" }, "0.00123"],
    [3, { decimals: 2, locale: "en" }, "3.00"],
    [true, {}, "yes"],
    [null, { unit: "€" }, "–"],
    ["2026-12-31", { locale: "en-GB" }, "31 Dec 2026"],
    ["Ada", {}, "Ada"],
  ])("%s %o", (value, style, text) => expect(figure(value, style)).toBe(text));
});

describe("results", () => {
  const of = (source: string, told: [string, Value | Record<string, Value>][] = []) => results(part(source), new Map(told), TODAY);

  test("each part's own value", () => {
    const found = of(
      "box\n- field: Amount\n  value: 1,250.5\n- field: Who\n  type: text\n  value: 12\n- field: Day\n  type: day\n  value: 2026-12-31\n- slider: Rate\n  value: 150\n- choice: Unit\n  option: Mile = 1.609\n  option: Yard\n  value: mile\n- steps: Pack\n  step: A\n  step: B\n  done: 1, 2, 9\n- counter: Cups\n- sum: Left\n  formula: days_until(day) + pack",
    );
    const values = [1250.5, "12", "2026-12-31", 100, 1.609, 2, 0, 13];
    expect(values.map((_, index) => found.byPath.get(keyOf([index])))).toEqual(values.map((value) => ({ value })));
    expect(found.byName("Amount")).toBe(1250.5);
    expect(found.byName("nobody")).toBeUndefined();
  });

  test("sums use other sums, whatever their order", () => {
    expect(of("box\n- sum: C\n  formula: b * 2\n- sum: B\n  formula: a + 1\n- field: A\n  value: 3").byName("c")).toBe(8);
  });

  test("a circle is a problem, not a hang", () => {
    const found = of("box\n- sum: A\n  formula: b\n- sum: B\n  formula: a + 1\n- sum: C\n  formula: c");
    for (const path of ["0", "1", "2"]) expect(found.byPath.get(path)).toEqual({ problem: expect.stringContaining("worked out from itself") as string });
  });

  test("a problem names the part by its title", () => {
    const found = of("box\n- field: Loan term\n- field: Name\n  value: Ada\n- sum: A\n  formula: loan_term * 2\n- sum: B\n  formula: name * 2\n- sum: C\n  formula: 1 / 0");
    expect(found.byPath.get("2")).toEqual({ problem: "“Loan term” is empty" });
    expect(found.byPath.get("3")).toEqual({ problem: "“Name” is not a number" });
    expect(found.byPath.get("4")).toEqual({ problem: "A number cannot be divided by zero" });
  });

  test("what a part tells", () => {
    const source = "box\n- number: Open\n- progress: Done\n  from: page\n- table: Costs\n  show: pages\n- sum: All\n  formula: sum(costs.price) + open + done";
    expect(of(source).byPath.get("3")).toHaveProperty("problem");
    expect(of(source, [["0", 4], ["1", 50], ["2", { Price: [1, null, 2] }]]).byName("all")).toBe(57);
  });

  test("a table's own rows, with what is worked out in them", () => {
    const found = of("box\n- table: Items\n  columns: What | Price | How many\n  row: Tent | €120 | 1\n  row: Cup | 3 | 4\n  row: Rope\n  calc: Cost = price * how_many\n  calc: Double = cost * 2\n- sum: All\n  formula: sum(items.cost)\n- sum: Rows\n  formula: count(items)\n- sum: Twice\n  formula: max(items.double)");
    expect([found.byName("all"), found.byName("rows"), found.byName("twice")]).toEqual([132, 3, 240]);
  });

  test("a worked out column uses the rest of the widget, and the sum of a column beside it", () => {
    const table = "- table: Items\n  columns: What | Price\n  row: Tent | 30\n  row: Cup | 10\n  calc: Share = price / total * factor";
    const total = "- sum: Total\n  formula: sum(items.price)";
    for (const parts of [`${table}\n${total}`, `${total}\n${table}`]) {
      const source = `box\n${parts}\n- slider: Factor\n  value: 100\n- sum: Most\n  formula: max(items.share)`;
      expect(of(source).byName("most")).toBe(75);
      expect(plain(source, TODAY)).toContain("Tent | 30    | 75");
    }
  });

  test("a column worked out from its own total is a circle", () => {
    const found = of("box\n- table: Items\n  columns: Price\n  row: 1\n  calc: Share = price / total\n- sum: Total\n  formula: sum(items.share)");
    expect(found.byPath.get("1")).toEqual({ problem: "“Total” is worked out from itself" });
  });

  test("words with values in them", () => {
    const get = (name: string) => ({ pages: 12 as Value, left: null })[name];
    expect(filled("{pages} of {Pages}, {left}, {nobody}, {{date}}", get, String)).toBe("12 of 12, null, {nobody}, {{date}}");
  });
});

describe("plain", () => {
  test.each([
    ["counter: Glasses of water\nvalue: 3\ngoal: 8", "Glasses of water: 3 of 8"],
    ["steps: Pack\nstep: Passport\nstep: Keys\ndone: 1", "Pack\n[x] Passport\n[ ] Keys"],
    ["list: Tasks due this week\nwhen: this week", "Tasks due this week (shown in KastenFlow)"],
    ["list\nwhen: this week", "Open tasks this week (shown in KastenFlow)"],
    ["table: Costs\ncolumns: What | Price\nrow: Tent | 120\nrow: Cup | 3", "Costs\nWhat | Price\nTent | 120\nCup  | 3"],
    ["box: Bill\n- field: Total\n  value: 90\n- field: People\n- sum: Each\n  formula: total / 3\n- sum: Rest\n  formula: total / people\n- text: That is {each}.", "Bill\nTotal: 90\nPeople: –\nEach: 30\nRest: –\nThat is 30."],
    ["habit: Read\ndone: 2026-12-01", `Read: 1 day, the last on ${figure("2026-12-01")}`],
    ["countdown: Focus\ntimer: 25m", "Focus: a timer of 25m"],
    ["hello there", "hello there"],
  ])("%s", (source, text) => expect(plain(source, TODAY)).toBe(text));

  test("never the raw lines", () => {
    const text = plain("tabs\n- clock: Here\n  zone: Tokyo = Asia/Tokyo\n- button: Go\n  text: x\n- gauge: Speed\n  needle: red\n- chart: By week\n  show: tasks\n  by: week\n- progress: All\n  from: page");
    expect(text).not.toMatch(/zone|needle|^- |by:|from/m);
  });
});

test("reading the same lines again is the same answer", () => expect(read("counter: A")).toBe(read("counter: A")));
