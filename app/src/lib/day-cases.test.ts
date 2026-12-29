// The cases the core is held to as well: what day a stamp names, in the zone
// this test runs in, and the days a word covers.

import { describe, expect, it } from "vitest";

import cases from "../../../fixtures/days/days.json";
import { addDays, dayOf, daysBetween, momentOf } from "./dates";
import { DAY_WORDS, daySpan, dayWordOf } from "./day-words";

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONES = ["UTC", "Pacific/Kiritimati", "America/Los_Angeles"] as const;
const here = ZONES.find((z) => z === (process.env.TZ ?? zone));

describe("days", () => {
  it.runIf(here)("names the day a stamp was written on", () => {
    for (const { stamp, day, why } of cases.stamps) expect(dayOf(stamp), `${stamp} in ${here}: ${why}`).toBe(day?.[here!] ?? null);
  });

  it("counts days on the calendar, and puts stamps in order by their moment", () => {
    for (const { from, days, to, why } of cases.steps) {
      expect(addDays(from, days), why).toBe(to);
      expect(daysBetween(from, to), why).toBe(days);
    }
    const moments = cases.moments.map((stamp) => momentOf(stamp)!);
    expect([...moments].sort((a, b) => a - b)).toEqual(moments);
    expect(momentOf("2026-12-24")).toBe(new Date(2026, 11, 24).getTime());
  });

  it("covers the days of every word", () => {
    for (const { word, today, weekStart, from, to } of cases.words) expect(daySpan(dayWordOf(word)!, today, weekStart), `${word} on ${today}`).toEqual({ from, to });
    for (const word of DAY_WORDS) expect(cases.words.some((c) => c.word === word), word).toBe(true);
    expect(dayWordOf("someday")).toBeNull();
  });
});
