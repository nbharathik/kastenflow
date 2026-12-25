import { describe, expect, it } from "vitest";

import { excerptOf, headingOver, removedWords } from "./words";

const lit = ({ text, marks }: ReturnType<typeof excerptOf>) => marks.map(([a, b]) => text.slice(a, b));

describe("a piece of removed text in one line", () => {
  it("leaves out a list's mark and joins its lines, with the words still lit", () => {
    const line = excerptOf({ text: "- [ ] Call the\nboat yard", marks: [[15, 19]] });
    expect(line.text).toBe("Call the boat yard");
    expect(lit(line)).toEqual(["boat"]);
  });

  it("begins near a word that stands far in", () => {
    const text = `${"some words before it ".repeat(20)}harbour key${" and after".repeat(40)}`;
    const line = excerptOf({ text, marks: [[420, 427]] });
    expect(line.text.startsWith("…")).toBe(true);
    expect(line.text.endsWith("…")).toBe(true);
    expect(line.text.indexOf("harbour")).toBeLessThan(60);
    expect(lit(line)).toEqual(["harbour"]);
  });

  it("says when it was removed, and by which agent", () => {
    expect(removedWords({ removed: Date.now(), by: "claude-code" })).toBe("Removed today by claude-code");
  });
});

describe("the heading it stood under", () => {
  it("is the last one above it, code left out", () => {
    const body = "Top line\n\n# Plans\n\n```\n# not one\n```\n\nThe harbour key.\n\n# Later\n";
    expect(headingOver(body, "The harbour key.")).toBe("Plans");
    expect(headingOver(body, "Top line")).toBeNull();
    expect(headingOver(body, "Not in it")).toBeNull();
  });
});
