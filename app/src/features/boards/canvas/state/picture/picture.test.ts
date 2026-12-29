// A board as a picture: what is in it, where it breaks lines, and that the
// PDF's own table of contents is right.

import { describe, expect, it } from "vitest";

import type { BoardNode } from "../../../../../lib/vault/types";
import type { BoardDoc } from "../../model/apply";
import { drawBoard } from "./draw";
import { DARK, LIGHT, mix } from "./look";
import { sceneOf } from "./part";
import { pdfOf } from "./pdf";
import { wordsOf } from "./pdf-words";
import { fitting, markdownLines, measurer, wrap } from "./words";

const node = (patch: Partial<BoardNode> & { id: string }): BoardNode => ({ kind: "text", x: 0, y: 0, width: 200, height: 100, ...patch });
const doc: BoardDoc = {
  path: "projects/demo/boards/plan.canvas",
  title: "Plan",
  nodes: [
    node({ id: "s", kind: "group", label: "To do", x: 0, y: 0, width: 500, height: 300 }),
    node({ id: "a", text: "**Buy** <clay> & \"glaze\"", x: 40, y: 60, color: "4" }),
    node({ id: "b", kind: "file", file: "assets/pot.png", x: 260, y: 60 }),
    node({ id: "far", shape: "diamond", text: "Later", x: 900, y: 60 }),
  ],
  edges: [
    { id: "in", from: "a", to: "b", label: "then" },
    { id: "out", from: "b", to: "far", color: "1" },
  ],
};
const measure = measurer();
const draw = (part: Parameters<typeof sceneOf>[1], look = LIGHT) => drawBoard({ ...sceneOf(doc, part)!, shown: new Map([["b", { title: "Pot", image: "data:image/png;base64,AA==" }]]) }, look, measure);

describe("a board as a picture", () => {
  it("is one SVG that names nothing outside itself and says the board's words", () => {
    const svg = draw({ of: "all" });
    const read = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(read.querySelector("parsererror")).toBeNull();
    expect([...read.querySelectorAll("text")].map((t) => t.textContent)).toEqual(["To do", "then", 'Buy <clay> & "glaze"', "Later"]);
    expect([...read.querySelectorAll("image")].map((i) => i.getAttribute("href"))).toEqual(["data:image/png;base64,AA=="]);
    expect(svg.replace('xmlns="http://www.w3.org/2000/svg"', "")).not.toMatch(/https?:|<script|foreignObject|var\(/);
    expect(read.documentElement.getAttribute("viewBox")).toBe("-32 -32 1164 364");
  });

  it("shows a section with what is in it, or only what is picked, with the connections between them", () => {
    const ids = (part: Parameters<typeof sceneOf>[1]) => ({ nodes: sceneOf(doc, part)?.nodes.map((n) => n.id), edges: sceneOf(doc, part)?.edges.map((e) => e.id) });
    expect(ids({ of: "section", id: "s" })).toEqual({ nodes: ["s", "a", "b"], edges: ["in"] });
    expect(ids({ of: "picked", ids: ["b", "far"] })).toEqual({ nodes: ["b", "far"], edges: ["out"] });
    expect(sceneOf({ ...doc, nodes: [] }, { of: "all" })).toBeNull();
  });

  it("is light unless dark is asked for", () => {
    expect(draw({ of: "all" })).toContain(`fill="${LIGHT.paper}"`);
    expect(draw({ of: "all" }, DARK)).toContain(`fill="${DARK.paper}"`);
    expect(mix("#ffffff", "#000000", 0.5)).toBe("#808080");
  });

  it("breaks lines at words, cuts a word that is too long, and says when some do not fit", () => {
    const each = () => 10;
    const byLetter = (text: string) => text.length * each();
    expect(wrap("one two three", 70, 14, false, byLetter)).toEqual(["one two", "three"]);
    expect(wrap("abcdefghij", 40, 14, false, byLetter)).toEqual(["abcd", "efgh", "ij"]);
    const lines = markdownLines("# Big\n- [x] done\n- point", 400, byLetter);
    expect(lines.map((l) => l.text)).toEqual(["Big", "☑ done", "• point"]);
    expect(fitting(lines, 50).map((l) => l.text)).toEqual(["Big", "☑ done…"]);
  });
});

describe("the PDF", () => {
  it("lists where each of its objects starts, one page for each picture", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const page = { jpeg, pixels: { width: 20, height: 10 }, points: { width: 7.5, height: 3.75 } };
    const text = new TextDecoder("latin1").decode(pdfOf("Plän", [page, page]));
    expect(text).toContain("/Count 2 /Kids [8 0 R 11 0 R]");
    expect(text).toContain("<FEFF0050006c00e4006e>");
    const table = Number(/startxref\n(\d+)/.exec(text)![1]);
    expect(text.slice(table, table + 4)).toBe("xref");
    const starts = [...text.slice(table).matchAll(/^(\d{10}) 00000 n /gm)].map((m) => Number(m[1]));
    expect(starts).toHaveLength(13);
    starts.forEach((at, i) => expect(text.slice(at).startsWith(`${i + 1} 0 obj`)).toBe(true));
  });

  it("has the words of the picture where they are drawn, in any language", () => {
    const svg = draw({ of: "all" });
    const words = wordsOf(svg, 0.5, measure);
    expect(words.map((w) => w.text)).toContain('Buy <clay> & "glaze"');
    const later = words.find((w) => w.text === "Later")!;
    // The middle of the shape, half as large as on the board.
    const { frame } = sceneOf(doc, { of: "all" })!;
    expect(later.x + later.width / 2).toBeCloseTo((1000 - frame.x) * 0.5, 0);
    expect(later.y).toBeGreaterThan(0);
    const text = new TextDecoder("latin1").decode(pdfOf("Plan", [{ jpeg: new Uint8Array(1), pixels: { width: 1, height: 1 }, points: { width: 9, height: 9 }, words: [{ ...later, text: "日本" }] }]));
    expect(text).toContain("<65e5672c> Tj");
    expect(text).toContain("3 Tr");
  });
});
