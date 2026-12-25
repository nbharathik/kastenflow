import { describe, expect, it } from "vitest";

import { firstWords, timeToSay } from "./summary.ts";

const words = (count: number) => Array.from({ length: count }, () => "word").join(" ");

describe("the line the notes fold to", () => {
  it("has the words without their marks, on one line", () => {
    expect(firstWords("## Start\n\nWith **the** question, *then* a [link](https://a.example).\n\n- one\n- `two`\n1. three")).toBe("Start With the question, then a link. one two three");
    expect(firstWords("> ==Pause== here\n\n---\n\n~~not this~~")).toBe("Pause here not this");
  });

  it("leaves marks that are only characters", () => {
    expect(firstWords("2 * 3 * 4 in snake_case_name")).toBe("2 * 3 * 4 in snake_case_name");
  });

  it("says nothing for notes with no words, and stops at some length", () => {
    expect(firstWords(" \n\n ")).toBe("");
    expect(firstWords(words(5000)).length).toBeLessThanOrEqual(240);
  });
});

describe("how long the notes take to say", () => {
  it("is told in tens of seconds, then in half minutes", () => {
    expect(timeToSay("")).toBe("");
    expect(timeToSay("- ")).toBe("");
    expect(timeToSay("Hello")).toBe("About 10 sec to say");
    expect(timeToSay(words(65))).toBe("About 30 sec to say");
    expect(timeToSay(words(130))).toBe("About 1 min to say");
    expect(timeToSay(words(200))).toBe("About 1.5 min to say");
    expect(timeToSay(words(1300))).toBe("About 10 min to say");
  });
});
