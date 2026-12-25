import { describe, expect, it } from "vitest";

import type { Found, Passage } from "../../lib/vault/search-types";
import { hitFrom, litParts, litWords, rowsOf, trimmed } from "./rows";

const found = (path: string, more: Partial<Found> = {}): Found => ({ path, title: path, icon: null, kind: "page", project: null, snippet: "", titleMarks: [], snippetMarks: [], heading: null, near: false, ...more });
const lines = (n: number): Passage[] => Array.from({ length: n }, (_, line) => ({ line, text: `tent ${line}`, marks: [[0, 4]], heading: null }));

describe("what was found as rows", () => {
  it("puts a page's sentences under it, the first three until it is unfolded", () => {
    const hits = [found("a"), found("b", { snippet: "a tent", snippetMarks: [[2, 6]] }), found("c", { near: true })];
    const passages = (f: Found) => (f.path === "a" ? lines(6) : null);
    const shut = rowsOf(hits, passages, new Set());
    expect(shut.main).toEqual(["a", "a#0", "a#1", "a#2", "a#more", "b", "b#0"]);
    expect(shut.near).toEqual(["c"]);
    expect(shut.of.get("a#more")).toMatchObject({ more: 3 });
    expect(rowsOf(hits, passages, new Set(["a"])).main).toEqual(["a", "a#0", "a#1", "a#2", "a#3", "a#4", "a#5", "a#more", "b", "b#0"]);
  });

  it("shows a fourth sentence rather than naming it", () => {
    expect(rowsOf([found("a")], () => lines(4), new Set()).main).toEqual(["a", "a#0", "a#1", "a#2", "a#3"]);
  });

  it("goes from hit to hit across pages, and round", () => {
    const rows = rowsOf([found("a"), found("b")], (f) => (f.path === "a" ? lines(6) : null), new Set());
    expect(hitFrom(rows, null, 1)).toBe("a#0");
    expect(hitFrom(rows, "a", 1)).toBe("a#0");
    expect(hitFrom(rows, "a#2", 1)).toBe("b");
    expect(hitFrom(rows, "b", 1)).toBe("a#0");
    expect(hitFrom(rows, "a#0", -1)).toBe("b");
    expect(hitFrom(rows, null, -1)).toBe("b");
    expect(hitFrom(rowsOf([], () => null, new Set()), null, 1)).toBeNull();
  });
});

describe("the words lit", () => {
  it("cut a text into parts, whatever the marks", () => {
    expect(litParts("a blue tent", [[2, 6], [4, 8], [7, 40]])).toEqual([
      { text: "a ", lit: false },
      { text: "blue", lit: true },
      { text: " t", lit: true },
      { text: "ent", lit: true },
    ]);
    expect(litWords({ text: "Tent and pegs", marks: [[9, 13], [0, 4]] })).toEqual(["pegs", "Tent"]);
  });

  it("stay in sight in a narrow row", () => {
    const text = "Before we left for the mountains in the early morning somebody had to pack the tent";
    const cut = trimmed(text, [[79, 83]]);
    expect(cut.text.startsWith("…")).toBe(true);
    expect(cut.text.slice(...cut.marks[0]!)).toBe("tent");
    expect(cut.marks[0]![0]).toBeLessThan(40);
    expect(trimmed("the tent", [[4, 8]])).toEqual({ text: "the tent", marks: [[4, 8]] });
  });
});
