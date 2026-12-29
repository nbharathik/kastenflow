import { describe, expect, it } from "vitest";

import type { BoardNode, NoteMeta } from "../../../../lib/vault/types";
import { clearCorner, pickPaste, pieces, stickySize } from "./pasted";

const notes = [{ path: "cards/idea.md", id: "n1", title: "Idea", kind: "card" }] as unknown as NoteMeta[];
const from = { path: "library/main.canvas", project: null };
const pick = (text: string, html = "", files: File[] = []) => pickPaste({ text, html, files }, notes, from);

describe("what a paste is", () => {
  it("knows addresses, links to notes and boards, and words", () => {
    expect(pick("https://example.com/a?b=1\r\n")).toEqual({ kind: "cards", targets: [{ url: "https://example.com/a?b=1" }] });
    expect(pick("[[Idea]]\nwww.example.com\n[Plan](kasten:board/library/plan.canvas)\nkasten:note/n1")).toEqual({
      kind: "cards",
      targets: [{ path: "cards/idea.md" }, { url: "https://www.example.com" }, { path: "library/plan.canvas" }, { path: "cards/idea.md" }],
    });
    expect(pick("see https://example.com")).toMatchObject({ kind: "words" });
    expect(pick("[[Nowhere]]")).toMatchObject({ kind: "words" });
    expect(pick("  \n")).toBeNull();
  });

  it("takes a picture, but the words where an office app copies both", () => {
    const picture = new File(["x"], "image.png", { type: "image/png" });
    expect(pick("", "<img src='x'>", [picture])).toEqual({ kind: "files", files: [picture] });
    expect(pick("/home/me/a.png", "", [picture])).toMatchObject({ kind: "files" });
    expect(pick("Total", "<b>Total</b>", [picture])).toEqual({ kind: "words", text: "Total" });
  });
});

describe("the parts of a text", () => {
  it("are the items of a list with what is under them, paragraphs, or short lines", () => {
    expect(pieces("- one\n  - under\n- [x] two\n\n3. three")).toEqual(["one\n- under", "- [x] two", "three"]);
    expect(pieces("First line\nsecond line\n\nNext")).toEqual(["First line\nsecond line", "Next"]);
    expect(pieces("a\nb\nc")).toEqual(["a", "b", "c"]);
    expect(pieces("a street\na town")).toEqual(["a street\na town"]);
  });
});

it("finds the nearest free place, and does not mind a section", () => {
  const box = { x: 0, y: 0, width: 100, height: 100 };
  const node = (patch: Partial<BoardNode>): BoardNode => ({ id: "a", kind: "text", x: 0, y: 0, width: 100, height: 100, ...patch });
  expect(clearCorner([node({ kind: "group", width: 900, height: 900 })], box)).toEqual({ x: 0, y: 0 });
  const at = clearCorner([node({})], box);
  expect(Math.max(Math.abs(at.x), Math.abs(at.y))).toBe(120);
});

it("makes a long text a bigger sticky", () => {
  expect(stickySize("Hi")).toEqual({ width: 260, height: 120 });
  expect(stickySize("word ".repeat(200)).width).toBe(420);
});
