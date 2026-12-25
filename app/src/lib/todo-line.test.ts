import { describe, expect, it } from "vitest";

import { readTodoLine, todoMarkdown } from "./todo-line";

// A Wednesday.
const now = new Date(2026, 9, 7, 10, 0);
const read = (text: string) => readTodoLine(text, { now });
const kept = (text: string) => todoMarkdown(read(text));

describe("a day at the end of a to-do", () => {
  it("is read in words, with a time, and leaves the rest", () => {
    expect(read("Call Anna Friday")).toEqual({ text: "Call Anna", day: "2026-10-09", time: null, at: 10 });
    expect(kept("Pay the rent in two weeks")).toBe("Pay the rent @2026-10-21");
    expect(kept("Dentist tomorrow 3pm")).toBe("Dentist @2026-10-08 15:00");
    expect(kept("Dentist at 9:05 on 12 oct")).toBe("Dentist @2026-10-12 09:05");
    expect(kept("Send it by next friday")).toBe("Send it @2026-10-16");
    expect(kept("Call Anna, the day after tomorrow")).toBe("Call Anna @2026-10-09");
    expect(read("  Finish report due on friday ").at).toBe(16);
  });

  it("follows the day weeks start on", () => {
    expect(readTodoLine("Plan next sun", { now, weekStart: 0 }).day).toBe("2026-10-11");
    expect(readTodoLine("Plan next sun", { now, weekStart: 1 }).day).toBe("2026-10-18");
  });

  it("is never taken from the middle, or from words that need it", () => {
    for (const line of ["Read friday's paper", "Tell Anna friday is fine", "Buy a gift for Sunday", "Lie in the sun", "Talk to Tom", "Ring Tom", "Do it now", "Shop on Black Friday", "Compare monday, friday", "Finish before friday", "Notes from yesterday", "Minutes of last week", "Look at version 3", "Call at 3pm", "Pay feb 30"]) {
      expect(read(line), line).toEqual({ text: line, day: null, time: null, at: line.length });
    }
  });

  it("is not the whole line", () => {
    for (const line of ["friday", "tomorrow 3pm", "#home friday", "on monday", "", "  "]) expect(read(line).day, line).toBeNull();
    expect(read("friday").text).toBe("friday");
  });

  it("stays as it is when it is written as it is stored", () => {
    expect(read("Call Anna @2026-10-09 15:00")).toEqual({ text: "Call Anna", day: "2026-10-09", time: "15:00", at: 10 });
    expect(kept("Prepare [[2026-10-09]] friday")).toBe("Prepare [[2026-10-09]] friday");
    expect(kept("Call @2026-10-09 with Anna friday")).toBe("Call @2026-10-09 with Anna friday");
  });
});

describe("a to-do that repeats", () => {
  it("keeps its words and gets its first day, today counted", () => {
    expect(kept("Water the plants every monday")).toBe("Water the plants every monday @2026-10-12");
    expect(kept("Stand-up every wednesday")).toBe("Stand-up every wednesday @2026-10-07");
    expect(kept("Stretch every day")).toBe("Stretch every day @2026-10-07");
    expect(kept("Rent every month on the 1st")).toBe("Rent every month on the 1st @2026-11-01");
    expect(kept("Rent every month on the last day")).toBe("Rent every month on the last day @2026-10-31");
    expect(kept("Bins every other friday")).toBe("Bins every other friday @2026-10-09");
    expect(kept("Stand-up every monday 9am")).toBe("Stand-up every monday @2026-10-12 09:00");
  });

  it("begins on a day typed behind its rule", () => {
    expect(kept("Clean every week friday")).toBe("Clean every week @2026-10-09");
    expect(kept("Clean every second friday")).toBe("Clean every second friday");
  });
});
