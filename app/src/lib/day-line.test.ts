import { describe, expect, it } from "vitest";

import { dayLine } from "./day-line";

const todo = (text: string, due: string | null = null) => ({ text, due });

describe("a journal day in one line", () => {
  it("names the first to-do of a day of to-dos, without heading and day marks", () => {
    const first = todo("Call Anna @2027-01-08 15:00", "2027-01-08");
    expect(dayLine("To-dos Call Anna @2027-01-08 15:00", [first])).toBe("Call Anna");
    expect(dayLine("To-dos Call Anna @2027-01-08 15:00 Milk Bread", [first, todo("Milk"), todo("Bread")])).toBe("Call Anna and 2 more to-dos");
  });

  it("leaves what somebody wrote as it is", () => {
    expect(dayLine("A long walk by the river. To-dos Milk", [todo("Milk")])).toBe("A long walk by the river. To-dos Milk");
    expect(dayLine("To-dos are never done.", [])).toBe("To-dos are never done.");
    expect(dayLine("", [])).toBe("");
  });
});
