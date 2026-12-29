import { expect, it } from "vitest";

import type { TaskRow } from "../../lib/vault/types";
import { comingBack } from "./repeats";
import { steady } from "./steady";

const task = (text: string, due: string | null, extra: Partial<TaskRow> = {}): TaskRow => ({ path: "a.md", title: "A", icon: null, line: 0, done: false, text, due, ...extra });
const days = (text: string, due: string, first: string, last: string, today = "2026-12-25") => [...comingBack([task(`${text} @${due}`, due)], first, last, today).keys()];

it("shows a repeating to-do on its next days within those shown, after its own", () => {
  expect(days("Water the plants every monday", "2026-12-28", "2026-11-30", "2027-01-10")).toEqual(["2027-01-04"]);
  expect(days("Water the plants every monday", "2026-12-28", "2027-02-01", "2027-02-28")).toEqual(["2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"]);
  // A later day of its own shows nothing before it.
  expect(days("Water the plants every monday", "2027-01-04", "2026-11-30", "2027-01-03")).toEqual([]);
});

it("does not bring one that is late back in the past", () => {
  expect(days("Stretch every day", "2026-12-20", "2026-12-21", "2026-12-27")).toEqual(["2026-12-26", "2026-12-27"]);
});

it("keeps a month's last day through a short month", () => {
  expect(days("Pay the rent every month", "2027-01-31", "2027-02-01", "2027-04-04")).toEqual(["2027-02-28", "2027-03-31"]);
});

it("leaves out what is done, has no day or does not repeat", () => {
  const rows = [task("Run every day", null), task("Run every day @2026-12-25", "2026-12-25", { done: true }), task("Read everything @2026-12-25", "2026-12-25")];
  expect(comingBack(rows, "2026-12-21", "2026-12-27", "2026-12-25").size).toBe(0);
});

it("keeps the lists of the days on which nothing changed", () => {
  const a = task("a", "2026-12-25");
  const before = new Map([["2026-12-25", [a]], ["2026-12-26", [task("b", "2026-12-26")]]]);
  expect(steady(before, new Map([["2026-12-25", [{ ...a }]], ["2026-12-26", [task("b", "2026-12-26")]]]))).toBe(before);
  const after = steady(before, new Map([["2026-12-25", [{ ...a }]], ["2026-12-26", [task("c", "2026-12-26")]]]));
  expect(after.get("2026-12-25")).toBe(before.get("2026-12-25"));
  expect(after.get("2026-12-26")![0]!.text).toBe("c");
});
