import { describe, expect, it } from "vitest";

import { daysOf, elsewhere, elsewhereLabel, openingDay } from "./opening";

const on = (...days: string[]) => daysOf(days.map((day) => ({ day })), []);

describe("where a database's calendar opens", () => {
  it.each([
    ["on today with a page this month", on("2026-12-30", "2027-01-02"), "2026-12-15"],
    ["on today without any page", on(), "2026-12-15"],
    ["on the nearest page behind", on("2026-03-01", "2026-09-14"), "2026-09-14"],
    ["on the nearest page to come", on("2026-03-01", "2027-02-10"), "2027-02-10"],
  ])("%s", (_, days, want) => expect(openingDay(days, "2026-12-15")).toBe(want));

  it("counts a stay that lasts through the month", () => {
    const trip = daysOf([], [{ start: "2026-11-20", end: "2027-01-05" }]);
    expect(openingDay(trip, "2026-12-15")).toBe("2026-12-15");
    expect(elsewhere(trip, "2026-12-01", "2026-12-31")).toBeNull();
  });

  it("names the next month with a page, else the last one", () => {
    const days = on("2026-03-01", "2026-09-14", "2026-11-02");
    expect(elsewhereLabel(elsewhere(days, "2026-08-01", "2026-08-31")!)).toBe("Next: September 2026");
    expect(elsewhereLabel(elsewhere(days, "2026-12-01", "2026-12-31")!)).toBe("Last: November 2026");
    expect(elsewhere(days, "2026-09-01", "2026-09-30")).toBeNull();
    expect(elsewhere(on(), "2026-09-01", "2026-09-30")).toBeNull();
  });
});
