import { expect, it } from "vitest";

import { nearestDay } from "./nearest";

it("finds the nearest day with something on it, the one to come when two are as near", () => {
  const on = (...days: string[]) => days.map((day) => ({ day }));
  expect(nearestDay([], [], "2026-10-02")).toBeNull();
  expect(nearestDay(on("2026-01-05", "2026-07-01", "2027-03-01"), [], "2026-10-02")).toBe("2026-07-01");
  expect(nearestDay(on("2026-10-01", "2026-10-03"), [], "2026-10-02")).toBe("2026-10-03");
  expect(nearestDay(on("2026-12-01"), [{ start: "2026-09-01", end: "2026-11-01" }], "2026-10-02")).toBe("2026-10-02");
  expect(nearestDay([], [{ start: "2026-01-01", end: "2026-02-10" }], "2026-10-02")).toBe("2026-02-10");
});
