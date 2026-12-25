import { describe, expect, it } from "vitest";

import { readTyped } from "./typed-line";

// A Wednesday.
const now = new Date(2026, 9, 7, 10, 0);

describe("the line at the top of Home", () => {
  it("is a thought for the Inbox, as typed", () => {
    expect(readTyped("  Call Anna friday ", { now })).toEqual({ kind: "note", markdown: "Call Anna friday" });
    expect(readTyped("[](https://example.com) reads well")).toEqual({ kind: "note", markdown: "[](https://example.com) reads well" });
    expect(readTyped("[x] is done")).toEqual({ kind: "note", markdown: "[x] is done" });
    expect(readTyped("[] one\n[] two")).toEqual({ kind: "note", markdown: "[] one\n[] two" });
  });

  it("is a to-do behind an empty box, with the day at its end", () => {
    for (const box of ["[] ", "[ ] ", "[]", "- [ ] "]) expect(readTyped(`${box}Call Anna friday`, { now })).toEqual({ kind: "todo", todo: { text: "Call Anna", day: "2026-10-09", time: null, at: 10 } });
    expect(readTyped("[]")).toEqual({ kind: "todo", todo: { text: "", day: null, time: null, at: 0 } });
  });

  it("leaves the words of a day alone that was turned down", () => {
    expect(readTyped("[] Watch Friday", { now, plain: true })).toEqual({ kind: "todo", todo: { text: "Watch Friday", day: null, time: null, at: 12 } });
  });
});
