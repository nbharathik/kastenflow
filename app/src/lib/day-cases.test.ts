// The cases the core is held to as well: what day a stamp names, in the zone
// this test runs in, and the days a word covers.

import { describe, expect, it } from "vitest";

import cases from "../../../fixtures/days/days.json";
import { dayOf } from "./dates";
import { DAY_WORDS, daySpan, dayWordOf } from "./day-words";

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONES = ["UTC", "Pacific/Kiritimati", "America/Los_Angeles"] as const;
const here = ZONES.find((z) => z === (process.env.TZ ?? zone));

describe("days", () => {
  it.runIf(here)("names the day a stamp was written on", () => {
    for (const { stamp, day, why } of cases.stamps) expect(dayOf(stamp), `${stamp} in ${here}: ${why}`).toBe(day?.[here!] ?? null);
  });

  it("covers the days of every word", () => {
    for (const { word, today, weekStart, from, to } of cases.words) expect(daySpan(dayWordOf(word)!, today, weekStart), `${word} on ${today}`).toEqual({ from, to });
    for (const word of DAY_WORDS) expect(cases.words.some((c) => c.word === word), word).toBe(true);
    expect(dayWordOf("someday")).toBeNull();
  });
});
