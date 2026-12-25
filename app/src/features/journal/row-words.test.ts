import { describe, expect, it } from "vitest";

import { mentionDay } from "../../lib/dates";
import { rowWords } from "./row-words";

const say = (text: string) => rowWords(text, "2027-01-08", "2026-12-25");

describe("a day's row in the journal list", () => {
  it("says a day of to-dos as a person would", () => {
    expect(say("To-dos Call Anna @2027-01-08 15:00")).toBe("To do: Call Anna at 15:00");
    expect(say("To-dos call Anna @2027-01-08 15:00 Buy milk @2027-01-08 Water the plants")).toBe("To do: call Anna at 15:00 · Buy milk · Water the plants");
  });

  it("keeps another day a to-do is for, in words", () => {
    expect(say("To-dos Pack @2027-01-10")).toBe(`To do: Pack (${mentionDay("2027-01-10", "2026-12-25")})`);
  });

  it("leaves what a person wrote as it is", () => {
    for (const text of ["Walked by the sea.", "To-dos are never done", "Wrote to anna@2027-01-08.example", ""]) expect(say(text)).toBe(text);
    expect(say("To-dos")).toBe("");
  });
});
