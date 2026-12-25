// A run of steps in plain words.

import { describe, expect, it } from "vitest";

import { runWords, stepWords, whatItDoes, type ToolPart } from "./step-words";

let n = 0;
const step = (name: string, paths: string[] = [], more: Partial<NonNullable<ToolPart["result"]>> = {}): ToolPart => {
  const id = `c${++n}`;
  return { kind: "tool", call: { id, name, input: null }, result: { id, ok: true, summary: "Done", paths, ...more } };
};

describe("a run of steps in words", () => {
  it("counts pages, not calls, and says a noun once", () => {
    expect(runWords([step("read_note", ["a.md"]), step("read_note", ["b.md"]), step("read_note", ["c.md"]), step("append", ["d.md"]), step("edit_page", ["d.md"])])).toBe("Read 3 pages, changed 1");
    expect(runWords([step("read_note", ["a.md"]), step("add_to_board", ["b.canvas"])])).toBe("Read 1 page, changed 1 board");
  });

  it("says a page that was made, or read and then changed, once", () => {
    expect(runWords([step("create_note", ["a.md"]), step("append", ["a.md"])])).toBe("Made 1 page");
    expect(runWords([step("read_note", ["a.md"]), step("append", ["a.md"])])).toBe("Changed 1 page");
  });

  it("knows searching, moving, removing and tools it has no word for", () => {
    expect(runWords([step("search", ["a.md", "b.md"]), step("move_note", ["a.md"]), step("trash_note", ["b.md"])])).toBe("Searched your notes, moved 1 page, removed 1");
    expect(runWords([step("agent"), step("studio")])).toBe("2 steps");
    expect(runWords([step("read_note", ["a.md"]), step("studio")])).toBe("Read 1 page, 1 other step");
    expect(["mcp__kasten__read_note", "set_parent", "add_tags", "Grep"].map(whatItDoes)).toEqual(["read", "moved", "changed", "searched"]);
  });

  it("says what needs a look, and counts none of it as done", () => {
    const waiting = step("append", ["a.md"], { summary: "Proposal is waiting for review" });
    expect(runWords([step("read_note", ["b.md"]), waiting, step("append", ["c.md"], { ok: false })])).toBe("Read 1 page · 1 waits for you · 1 failed");
    expect(runWords([step("append", ["a.md"], { staged: true }), step("append", ["b.md"], { staged: true })])).toBe("2 changes to review");
  });

  it("says the step under way by its page or its words", () => {
    const doing = (name: string, input: unknown) => stepWords({ kind: "tool", call: { id: "x", name, input }, result: null }, (path) => (path === "a.md" ? "Hotel ideas" : path));
    expect(doing("read_note", { path: "a.md" })).toBe("Reading “Hotel ideas”");
    expect(doing("search", { query: "Lisbon" })).toBe("Searching for “Lisbon”");
    expect(doing("create_board", null)).toBe("Making a board");
    expect(doing("studio", {})).toBe("Studio");
  });
});
