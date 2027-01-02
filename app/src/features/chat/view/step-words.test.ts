// A run of steps in plain words.

import { describe, expect, it } from "vitest";

import { runWords, stepWords, whatItDoes, type ToolPart } from "./step-words";

/** The line as it reads: what was done, then what needs a look. */
const line = (parts: ToolPart[]) => Object.values(runWords(parts)).filter(Boolean).join(" · ");

let n = 0;
const step = (name: string, paths: string[] = [], more: Partial<NonNullable<ToolPart["result"]>> = {}): ToolPart => {
  const id = `c${++n}`;
  return { kind: "tool", call: { id, name, input: null }, result: { id, ok: true, summary: "Done", paths, ...more } };
};

describe("a run of steps in words", () => {
  it("counts pages, not calls, and says a noun once", () => {
    expect(line([step("read_note", ["a.md"]), step("read_note", ["b.md"]), step("read_note", ["c.md"]), step("append", ["d.md"]), step("edit_page", ["d.md"])])).toBe("Read 3 pages, changed 1");
    expect(line([step("read_note", ["a.md"]), step("add_to_board", ["b.canvas"])])).toBe("Read 1 page, changed 1 board");
  });

  it("says a page that was made, or read and then changed, once", () => {
    expect(line([step("create_note", ["a.md"]), step("append", ["a.md"])])).toBe("Made 1 page");
    expect(line([step("read_note", ["a.md"]), step("append", ["a.md"])])).toBe("Changed 1 page");
  });

  it("knows searching, moving, removing and tools it has no word for", () => {
    expect(line([step("search", ["a.md", "b.md"]), step("move_note", ["a.md"]), step("trash_note", ["b.md"])])).toBe("Searched your notes, moved 1 page, removed 1");
    expect(line([step("agent"), step("studio")])).toBe("2 steps");
    expect(line([step("read_note", ["a.md"]), step("studio")])).toBe("Read 1 page, 1 other step");
    expect(["mcp__kasten__read_note", "set_parent", "add_tags", "Grep"].map(whatItDoes)).toEqual(["read", "moved", "changed", "searched"]);
  });

  it("counts a tool used through another as the one it is", () => {
    const used = (tool: string, paths: string[]): ToolPart => ({ ...step("use_tool", paths), call: { id: `u${++n}`, name: "use_tool", input: { tool, arguments: {} } } });
    expect(line([used("lint_deck", ["a.deck"]), used("get_deck", ["b.deck"]), used("add_slide", ["b.deck"])])).toBe("Read 1 deck, changed 1");
  });

  it("says what needs a look, and counts none of it as done", () => {
    const waiting = step("append", ["a.md"], { summary: "Proposal is waiting for review" });
    expect(line([step("read_note", ["b.md"]), waiting, step("append", ["c.md"], { ok: false })])).toBe("Read 1 page · 1 waits for you · 1 did not work");
    expect(line([step("append", ["a.md"], { staged: true }), step("append", ["b.md"], { staged: true })])).toBe("2 changes to review");
  });

  it("says the step under way by its page or its words", () => {
    const doing = (name: string, input: unknown) => stepWords({ kind: "tool", call: { id: "x", name, input }, result: null }, (path) => (path === "a.md" ? "Hotel ideas" : path));
    expect(doing("read_note", { path: "a.md" })).toBe("Reading “Hotel ideas”");
    expect(doing("search", { query: "Lisbon" })).toBe("Searching for “Lisbon”");
    expect(doing("create_board", null)).toBe("Making a board");
    expect(doing("mcp__kasten__use_tool", { tool: "lint_deck", arguments: { deck: "a.md" } })).toBe("Reading “Hotel ideas”");
    expect(doing("studio", {})).toBe("Studio");
  });
});
