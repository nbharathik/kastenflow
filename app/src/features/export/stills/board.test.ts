import { describe, expect, it } from "vitest";

import type { BoardNode } from "../../../lib/vault/types";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { stillOf } from "./board";
import { boardSvg } from "./board-svg";
import { fitted, linesOf, widthOf, wrap } from "./board-text";
import type { StillContext, Thing } from "./registry";

const CANVAS = {
  nodes: [
    { id: "s", type: "group", x: -40, y: -80, width: 700, height: 400, label: "Plans & ideas" },
    { id: "a", type: "text", x: 0, y: 0, width: 220, height: 120, text: "# Start\n- **bold** <words>", color: "3" },
    { id: "n", type: "file", x: 340, y: 0, width: 240, height: 140, file: "library/a.md" },
    { id: "gone", type: "file", x: 340, y: 160, width: 240, height: 140, file: "library/gone.md" },
  ],
  edges: [{ id: "e", fromNode: "a", toNode: "n", label: "leads to" }],
};

async function still(path: string, canvas: unknown = CANVAS) {
  const client = new MemoryVault({ "library/a.md": "---\nid: 01A\ntitle: Trip plan\ntags: [travel]\n---\nWhere to go.\n", "boards/map.canvas": JSON.stringify(canvas) });
  const ctx: StillContext = { client, notes: await client.list(), from: "library/a.md", theme: "light", today: "2026-10-23" };
  const thing: Thing = { target: { to: "file", kind: "board", path, title: "Map" }, part: "", label: "Map", lang: "", text: "" };
  return stillOf(thing, ctx);
}

describe("a whiteboard on paper", () => {
  it("is one SVG with its words as text, nothing that needs a browser and nothing from outside", async () => {
    const { picture, description, blocks } = await still("boards/map.canvas");
    const svg = new TextDecoder().decode(picture!.bytes);
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(doc.querySelector("parsererror")).toBeNull();
    const text = [...doc.querySelectorAll("text")].map((t) => t.textContent);
    for (const words of ["Plans & ideas", "Start", "bold <words>", "Trip plan", "Where to go.", "#travel", "leads to", "gone.md"]) expect(text).toContain(words);
    expect(svg).not.toMatch(/foreignObject|style=|var\(|https?:\/\/(?!www\.w3\.org)|NaN/);
    expect([picture!.width, picture!.height]).toEqual([748, 448]);
    expect(description).toBe("A whiteboard with 1 section, 2 notes, 1 sticky and 1 connection.");
    expect(blocks).toBeUndefined();
  });

  it("adds what it says as lists when the picture is too small to read on paper", async () => {
    const far = { ...CANVAS, nodes: [...CANVAS.nodes, { id: "z", type: "text", x: 4000, y: 0, width: 200, height: 80, text: "Far away\n- second" }] };
    const { blocks } = await still("boards/map.canvas", far);
    expect(blocks!.map((b) => b.type)).toEqual(["list", "paragraph", "list"]);
    expect(JSON.stringify(blocks)).toContain("Far away / second");
    expect(JSON.stringify(blocks)).toContain('"path":"library/a.md"');
  });

  it("says when there is none, and when it is empty", async () => {
    expect((await still("boards/none.canvas")).description).toBe("There is no whiteboard called “Map”.");
    const empty = await still("boards/map.canvas", { nodes: [], edges: [] });
    expect([empty.description, empty.picture]).toEqual(["An empty whiteboard.", undefined]);
  });

  it("hides what a folded section holds, and tells that the picture leaves words out", () => {
    const node = (over: Partial<BoardNode>): BoardNode => ({ id: "a", kind: "text", x: 0, y: 0, width: 100, height: 60, text: "Inside", ...over });
    const board = { title: "B", nodes: [node({ id: "s", kind: "group", x: -50, y: -50, width: 400, height: 300, label: "Folded", collapsed: true }), node({})], edges: [] };
    const drawn = boardSvg(board, new Map(), "dark", "")!;
    expect(drawn.cut).toBe(true);
    expect(drawn.svg).toContain("Folded (1 inside)");
    expect(drawn.svg).not.toContain("Inside<");
  });
});

describe("words in lines", () => {
  it("breaks between words, inside one that is longer than a line, and never over the width", () => {
    const lines = wrap([{ text: "one two three " }, { text: "Donaudampfschifffahrtsgesellschaft", bold: true }], 14, 90);
    expect(lines[0]!.map((r) => r.text).join("")).toBe("one two");
    for (const line of lines) expect(line.reduce((sum, r) => sum + widthOf(r.text, 14, r), 0)).toBeLessThanOrEqual(90);
    expect(lines.flat().map((r) => r.text).join("").replace(/\s/g, "")).toBe("onetwothreeDonaudampfschifffahrtsgesellschaft");
  });

  it("ends in dots where the box is full", () => {
    const { lines, cut } = fitted(linesOf("a\nb\nc", 100), 42, 100);
    expect([cut, lines.map((l) => l.runs[0]!.text)]).toEqual([true, ["a", "b…"]]);
  });
});
