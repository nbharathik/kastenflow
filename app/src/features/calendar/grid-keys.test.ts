import { describe, expect, it } from "vitest";

import { longDay } from "../../lib/dates";
import { calendarKey, dayAt, dayWords, monthsOn } from "./grid-keys";

const key = (k: string, extra: Partial<KeyboardEvent> = {}) => ({ key: k, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...extra });

describe("the calendar's keys", () => {
  it("go by day, week and month, and to the week's ends", () => {
    const from = "2026-12-25";
    const to = (k: string, weekStart = 1) => dayAt(key(k), from, "month", weekStart);
    expect(to("ArrowLeft")).toBe("2026-12-24");
    expect(to("ArrowRight")).toBe("2026-12-26");
    expect(to("ArrowUp")).toBe("2026-12-18");
    expect(to("ArrowDown")).toBe("2027-01-01");
    expect(to("PageUp")).toBe("2026-11-25");
    expect(to("PageDown")).toBe("2027-01-25");
    expect(to("Home")).toBe("2026-12-21");
    expect(to("End")).toBe("2026-12-27");
    expect(to("Home", 0)).toBe("2026-12-20");
    expect(to("End", 0)).toBe("2026-12-26");
    expect(to("x")).toBeNull();
  });

  it("turn the week by a week, and go down the agenda by a day", () => {
    expect(dayAt(key("PageDown"), "2026-12-25", "week")).toBe("2027-01-01");
    expect(dayAt(key("PageUp"), "2026-12-25", "week")).toBe("2026-12-18");
    expect(dayAt(key("ArrowDown"), "2026-12-25", "agenda")).toBe("2026-12-26");
    expect(dayAt(key("ArrowUp"), "2026-12-25", "agenda")).toBe("2026-12-24");
  });

  it("leave keys with a modifier alone", () => {
    for (const held of ["altKey", "ctrlKey", "metaKey", "shiftKey"]) expect(dayAt(key("ArrowRight", { [held]: true }), "2026-12-25", "month")).toBeNull();
    expect(calendarKey(key("t", { ctrlKey: true }))).toBeNull();
    expect(calendarKey(key("m", { altKey: true }))).toBeNull();
  });

  it("stay in a month that is shorter", () => {
    expect(monthsOn("2026-01-31", 1)).toBe("2026-02-28");
    expect(monthsOn("2026-01-31", -2)).toBe("2025-11-30");
    expect(monthsOn("2026-12-15", 1)).toBe("2027-01-15");
  });

  it("have a letter for each layout, today, adding, the hours and the plan", () => {
    expect(["t", "T", "c", "m", "w", "a", "h", "p", "x", "ArrowLeft"].map((k) => calendarKey(key(k)))).toEqual(["today", "today", "add", "month", "week", "agenda", "hours", "plan", null, null]);
  });
});

describe("what a day is called", () => {
  const none = { todos: 0, notes: 0, events: 0, repeats: 0, journal: false };
  it("says the full date, then what is on it in few words", () => {
    expect(dayWords("2026-12-25", true, { ...none, todos: 2, events: 1 })).toBe(`${longDay("2026-12-25")}, today, 2 to-dos, 1 event`);
    expect(dayWords("2026-12-26", false, none)).toBe(longDay("2026-12-26"));
    expect(dayWords("2026-12-26", false, { ...none, notes: 1, repeats: 1, journal: true })).toBe(`${longDay("2026-12-26")}, 1 note, 1 repeat, journal`);
  });
});
