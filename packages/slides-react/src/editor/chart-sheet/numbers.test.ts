import type { Element } from "@kasten-slides/wasm";
import { beforeAll, describe, expect, it } from "vitest";

import { loadEngine, newDeck } from "../../test/engine.ts";
import type { SlidesHost } from "../host.ts";
import { MemoryHost } from "../memory-host.ts";
import { MOST_CATEGORIES, tablePatch, typedNumber, withPlaces } from "../panels/format/composites/chart-data.ts";
import { EditorSession } from "../session/session.ts";
import { pastedAt } from "./cells.ts";
import { rowsOfPaste } from "./clip.ts";
import { besideChart } from "./place.ts";
import { type FoundTable, changesOf, differing, followsTable, markdownOf, numberColumns, readAgain, readKept, tablesIn, takeFrom, unlink, wordsOf } from "./source.ts";
import { type ChartElement, sheetOf } from "./state.ts";

beforeAll(loadEngine);

const CHART = { type: "chart", id: "", kind: "bar", categories: ["Q1", "Q2"], series: [{ name: "A", values: [12, 19] }, { name: "B", values: [15, 17] }], x: 60, y: 60, w: 500, h: 300 } as Element;

async function open(extra: Partial<SlidesHost> = {}) {
  const session = new EditorSession(await newDeck("Talk"), Object.assign(new MemoryHost(), extra), { saveDelay: 60_000 });
  session.slides.add({ layout: "blank" });
  const [id = ""] = session.elements.insert([CHART]);
  const sheet = sheetOf(session);
  sheet.open(id);
  return { session, sheet, id, chart: () => session.elements.find([id])[0] as ChartElement };
}

describe("reading numbers and tables", () => {
  it("reads numbers as people type them, and nothing half typed or made of words", () => {
    expect(["1,234", "1.234,5", "2,5", "12%", "$5", "\u22123", "1.", "1e3"].map(typedNumber)).toEqual([1234, 1234.5, 2.5, 12, 5, -3, 1, 1000]);
    expect(["-", "", "1e", "n/a", "0x10", "Infinity", "1,2,3"].map(typedNumber)).toEqual([null, null, null, null, null, null, null]);
  });

  it("finds the cells in a Markdown table, a web page, a spreadsheet and CSV", () => {
    const rows = [["Month", "Visits"], ["Jan", "3"]];
    expect(rowsOfPaste({ html: "", text: "| Month | **Visits** |\n| --- | --: |\n| Jan | 3 |" })).toEqual(rows);
    expect(rowsOfPaste({ html: "<p>x</p><table><tr><th>Month<th>Visits<tr><td>Jan<td>3</table>", text: "x" })).toEqual(rows);
    expect(rowsOfPaste({ html: "", text: "Month\tVisits\r\nJan\t3\r\n" })).toEqual(rows);
    expect(rowsOfPaste({ html: "", text: "Month,Visits\nJan,3" })).toEqual(rows);
    expect(rowsOfPaste({ html: "", text: "Month;Visits\nJan;1,234" })).toEqual([["Month", "Visits"], ["Jan", "1.234"]]);
  });

  it("puts a paste in at the cell, grows the table, keeps what is not a number apart, and says what had no room", () => {
    const table = { categories: ["Q1", "Q2"], series: [{ name: "A", values: [1, 2] }] };
    const { table: made, odd } = pastedAt(table, { row: 2, col: 1 }, [["5", "6"], ["n/a", "7"]], false);
    expect(made.categories).toHaveLength(3);
    expect(made.series.map((s) => s.values)).toEqual([[1, 5, 0], [0, 6, 7]]);
    expect(odd).toEqual([{ at: { row: 3, col: 1 }, text: "n/a" }]);
    // A whole table at the first number brings its names.
    expect(pastedAt(table, { row: 1, col: 1 }, [["Month", "Visits"], ["Jan", "3"]], false).table).toMatchObject({ categories: ["Jan", "Q2"], series: [{ name: "Visits", values: [3, 2] }] });
    const long = pastedAt(table, { row: 1, col: 1 }, Array.from({ length: MOST_CATEGORIES + 2 }, (_, i) => [String(i)]), false);
    expect(long.table.categories).toHaveLength(MOST_CATEGORIES);
    expect(long.left).toContain("2 rows");
  });

  it("keeps the places of every series when a row of points is put in or taken away", async () => {
    const { session, sheet, id, chart } = await open();
    session.elements.patch({ kind: "line", spec: { mark: "point" }, series: [{ name: "A", values: [1, 2], x: [1, 3] }, { name: "B", values: [3, 4], x: [10, 30] }] }, [id]);
    sheet.lines("row", "insert", 2);
    expect(chart().series.map((s) => s.x)).toEqual([[1, 2, 3], [10, 2, 30]]);
    sheet.lines("row", "remove", 1);
    expect(chart().series.map((s) => s.x)).toEqual([[2, 3], [2, 30]]);
    const table = withPlaces({ categories: chart().categories, series: chart().series });
    expect(JSON.stringify(tablePatch(chart(), table).series)).toBe(JSON.stringify(chart().series));
  });
});

describe("typing in a cell", () => {
  it("moves the chart with each key, in one step of undo for a cell", async () => {
    const { session, sheet, chart } = await open();
    sheet.type("4");
    expect(chart().series[0]?.values).toEqual([4, 19]);
    sheet.type("42");
    expect(chart().series[0]?.values).toEqual([42, 19]);
    sheet.pick({ row: 2, col: 1 });
    sheet.type("7");
    sheet.type("70");
    session.undo();
    expect(chart().series[0]?.values).toEqual([42, 19]);
    session.undo();
    expect(chart().series[0]?.values).toEqual([12, 19]);
    session.undo();
    expect(session.slide.elements).toEqual([]);
  });

  it("does not join a key to a step that is not its own", async () => {
    const { session, sheet, chart } = await open();
    // The first key says what the cell holds already, so it makes no step.
    sheet.type("12");
    sheet.type("120");
    session.undo();
    expect(chart().series[0]?.values).toEqual([12, 19]);
  });

  it("keeps the last number while one is half typed, and shows words as no number without making them 0", async () => {
    const { sheet, chart } = await open();
    sheet.type("-");
    expect(chart().series[0]?.values[0]).toBe(12);
    sheet.type("-3");
    sheet.type("-3x");
    sheet.leave();
    expect(chart().series[0]?.values[0]).toBe(-3);
    const table = { categories: chart().categories, series: chart().series };
    expect(sheet.shown(table, { row: 1, col: 1 })).toEqual({ text: "-3x", odd: true });
    sheet.type("8");
    sheet.leave();
    expect(sheet.state.odd.size).toBe(0);
  });

  it("grows from the empty edge, and clears and pastes a range in one step each", async () => {
    const { session, sheet, chart } = await open();
    sheet.pick({ row: 3, col: 1 });
    sheet.type("5");
    sheet.type("55");
    expect(chart().series.map((s) => s.values)).toEqual([[12, 19, 55], [15, 17, 0]]);
    session.undo();
    expect(chart().categories).toEqual(["Q1", "Q2"]);
    sheet.pick({ row: 1, col: 1 });
    sheet.pick({ row: 2, col: 2 }, true);
    expect(sheet.copied()).toEqual([["12", "15"], ["19", "17"]]);
    sheet.clear();
    expect(chart().series.map((s) => s.values)).toEqual([[0, 0], [0, 0]]);
    session.undo();
    sheet.paste({ html: "", text: "1\t2\n3\t4" });
    expect(chart().series.map((s) => s.values)).toEqual([[1, 3], [2, 4]]);
    session.undo();
    expect(chart().series.map((s) => s.values)).toEqual([[12, 19], [15, 17]]);
  });

  it("closes when something else is picked", async () => {
    const { session, sheet } = await open();
    session.select([]);
    expect(sheet.state.id).toBeNull();
  });
});

describe("a chart that follows a table", () => {
  const PAGE = "| Team | Note | Won | Lost |\n| --- | --- | --- | --- |\n| Red *A* | x | 5 | 2 |\n| Blue \\| Co | y | 3 | 4 |\n";
  const host = (markdown: string | undefined): Partial<SlidesHost> => ({ readPage: async (path) => (markdown === undefined ? undefined : { path, title: "Scores", markdown }) });
  const linked = async (now: string | undefined) => {
    const kit = await open(host(now));
    const [table] = tablesIn(PAGE);
    const found: FoundTable = { place: { kind: "page", page: "scores.md", title: "Scores", index: 0 }, table: table! };
    takeFrom(kit.session, kit.chart(), found, ["Team", ...numberColumns(table!)]);
    return { ...kit, source: () => kit.chart().source! };
  };

  it("takes the number columns, keeps where they are from, and reads back exactly what it kept", async () => {
    const { session, chart, source } = await linked(PAGE);
    expect(chart()).toMatchObject({ categories: ["Red A", "Blue | Co"], series: [{ name: "Won", values: [5, 3] }, { name: "Lost", values: [2, 4] }] });
    expect(source()).toMatchObject({ kind: "table", page: "scores.md", title: "Scores", columns: ["Team", "Won", "Lost"] });
    const odd = { columns: ["a|b", "c\\"], rows: [["*x*", "1"], ["", "2"]] };
    expect(readKept(markdownOf(odd))).toEqual(odd);
    session.undo();
    expect(chart().source ?? null).toBeNull();
    expect(chart().categories).toEqual(["Q1", "Q2"]);
  });

  it("shows old and new, says what was changed by hand, and updates in one step of undo", async () => {
    const { session, sheet, chart } = await linked(`${PAGE.replace("| 5 |", "| 9 |")}| Green | z | 1 | 1 |\n`);
    const before = chart();
    const read = await readAgain(session.host, before.source!);
    if (!read.ok || !followsTable(before)) throw new Error("the table is there");
    expect(chart()).toEqual(before);
    const changes = changesOf(before, read.found);
    expect(changes.byHand).toBe(false);
    expect([...differing(wordsOf(changes.now), wordsOf(changes.was))]).toEqual(["1,1", "3,0", "3,1", "3,2"]);
    sheet.type("6");
    const typed = chart();
    expect(followsTable(typed) && changesOf(typed, read.found).byHand).toBe(true);
    takeFrom(session, typed, read.found, typed.source!.columns ?? []);
    expect(chart().series[0]?.values).toEqual([9, 3, 1]);
    session.undo();
    expect(chart()).toEqual(typed);
    unlink(session, chart());
    expect(chart().source ?? null).toBeNull();
    expect(chart().series[0]?.values).toEqual([6, 3]);
  });

  it.each([
    ["page", undefined, /page “Scores” cannot be found/],
    ["table", "Only words.", /has no table/],
    ["column", PAGE.replace("Lost", "Drawn"), /column “Lost” is not in the table/],
  ])("says plainly that the %s is missing, and leaves the chart alone", async (_what, now, says) => {
    const { session, chart } = await linked(now);
    const before = chart();
    const read = await readAgain(session.host, before.source!);
    expect(read.ok ? "" : read.why).toMatch(says);
    expect(chart()).toBe(before);
  });

  it("finds its table again when another was put above it", async () => {
    const { session, source } = await linked(`| A | B |\n| - | - |\n| x | 1 |\n\n${PAGE}`);
    const read = await readAgain(session.host, source());
    expect(read.ok && read.found.place).toMatchObject({ index: 1 });
  });
});

it("stands right of the chart, else left, else below, and never outside the window", () => {
  const size = { w: 400, h: 300 };
  const room = { w: 1200, h: 800 };
  expect(besideChart({ left: 100, top: 100, right: 600, bottom: 400 }, size, room)).toEqual({ left: 612, top: 100 });
  expect(besideChart({ left: 600, top: 100, right: 1100, bottom: 400 }, size, room)).toEqual({ left: 188, top: 100 });
  expect(besideChart({ left: 200, top: 100, right: 1000, bottom: 400 }, size, room)).toEqual({ left: 200, top: 412 });
  expect(besideChart({ left: 0, top: 0, right: 1200, bottom: 800 }, size, room)).toEqual({ left: 792, top: 492 });
});
