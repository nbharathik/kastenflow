import type { Element, Slide } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { changeWords, saysTheSame, wordChange } from "./words.ts";

const rich = (...lines: string[]) => ({ paragraphs: lines.map((t) => ({ runs: [{ t }] })) });
const text = (...lines: string[]) => ({ type: "text", id: "t", text: rich(...lines) }) as Element;
const table = (...rows: string[][]) => ({ type: "table", id: "b", columns: [], rows: rows.map((cells) => ({ cells: cells.map((cell) => ({ text: rich(cell) })) })) }) as Element;
const chart = (categories: string[], values: number[], format?: string) =>
  ({ type: "chart", id: "c", kind: "bar", categories, series: [{ name: "", values }], ...(format ? { spec: { encoding: { y: { format } } } } : {}) }) as Element;
const image = (src: string) => ({ type: "image", id: "i", src }) as Element;
const group = (...children: Element[]) => ({ type: "group", id: "g", children }) as Element;
const slide = (elements: Element[], notes = "") => ({ id: "s", layout: "blank", elements, notes }) as Slide;

describe("the words of a slide after a new design", () => {
  it("are the same wherever they stand: a list as steps, as a table, in a group, split over runs", () => {
    const before = slide([text("How we work"), text("Collect: ask ten people", "Sort: like with like")], "Say hello.");
    expect(saysTheSame(wordChange(before, slide([text("How we work"), table(["Collect", "ask ten people"], ["Sort", "like with like"])], "Say hello.")))).toBe(true);
    const steps = group(text("1"), text("Collect"), text("ask ten people"), text("2"), text("Sort"), text("like with like"));
    expect(saysTheSame(wordChange(before, slide([text("How we work"), steps], "Say hello.")))).toBe(true);
  });

  it("are not the same when one is lost, added, changed, or said less often", () => {
    expect(wordChange(slide([text("Costs fell by half")]), slide([text("Costs fell")]))).toMatchObject({ gone: ["by", "half"], added: [] });
    expect(wordChange(slide([text("Costs fell")]), slide([text("Costs fell sharply")]))).toMatchObject({ gone: [], added: ["sharply"] });
    expect(wordChange(slide([text("again and again")]), slide([text("and again")])).gone).toEqual(["again"]);
    expect(wordChange(slide([text("A")], "Thank Anna."), slide([text("A")], "")).gone).toEqual(["Thank", "Anna"]);
  });

  it("have numbers that count by what they are worth: in a chart, with separators, with a sign", () => {
    const before = slide([table(["2025", "1,200"], ["2026", "1,350.5"])]);
    expect(saysTheSame(wordChange(before, slide([chart(["2025", "2026"], [1200, 1350.5])])))).toBe(true);
    expect(wordChange(before, slide([chart(["2025", "2026"], [1200, 1530.5])]))).toMatchObject({ gone: ["1,350.5"], added: ["1530.5"] });
    expect(wordChange(slide([text("-5")]), slide([text("5")]))).toMatchObject({ gone: ["-5"], added: ["5"] });
    expect(saysTheSame(wordChange(slide([text("A 42%", "B 58%")]), slide([chart(["A", "B"], [0.42, 0.58], "0%")])))).toBe(true);
    expect(wordChange(slide([text("42%")]), slide([text("42")])).gone).toEqual(["%"]);
  });

  it("do not count the numbers of steps, but do count a number that was said", () => {
    expect(wordChange(slide([text("Plan")]), slide([text("Plan"), text("7")])).added).toEqual(["7"]);
    expect(wordChange(slide([text("2 teams")]), slide([text("1"), text("2"), text("teams")])).gone).toEqual([]);
  });

  it("go with the pictures: one that is left out is said", () => {
    const change = wordChange(slide([image("assets/a.png")]), slide([]));
    expect(change.pictures).toEqual(["assets/a.png"]);
    expect(changeWords(change)).toBe("A picture or film was left out.");
  });

  it("are named plainly, and only counted when there are many", () => {
    expect(changeWords(wordChange(slide([text("12 people")]), slide([text("13 people")])))).toBe("Words changed: “12” is gone, “13” is new.");
    expect(changeWords(wordChange(slide([text("a b c d e f g h")]), slide([])))).toContain("and 2 more are gone");
    expect(changeWords(wordChange(slide([]), slide([])))).toBe("Every word and number is as it was.");
  });
});
