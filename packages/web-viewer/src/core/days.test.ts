// The cases the desktop app and its core are held to as well: what day a stamp
// names, how days are counted and stamps put in order, in each zone they name.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { addDays, dayOf, daysBetween, dayOfStamp, momentOf, msToMidnight } from "./dates";
import { readNote } from "./note";
import { Vault } from "./vault";

type Zone = "UTC" | "Pacific/Kiritimati" | "America/Los_Angeles";
interface Cases {
  stamps: { stamp: string; day?: Partial<Record<Zone, string>> | null; why: string }[];
  steps: { from: string; days: number; to: string; why: string }[];
  moments: string[];
}
const cases = JSON.parse(readFileSync(join(import.meta.dirname, "../../../../fixtures/days/days.json"), "utf8")) as Cases;

const own = process.env.TZ;
afterEach(() => {
  if (own === undefined) delete process.env.TZ;
  else process.env.TZ = own;
});

describe.each(["UTC", "Pacific/Kiritimati", "America/Los_Angeles"] as const)("days in %s", (zone) => {
  const here = (test: () => void) => () => {
    process.env.TZ = zone;
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe(zone);
    test();
  };

  it("names the day a stamp was written on", here(() => {
    for (const { stamp, day, why } of cases.stamps) expect(dayOfStamp(stamp), `${stamp}: ${why}`).toBe(day?.[zone] ?? null);
  }));

  it("gives a to-do the day its stamp names", here(() => {
    for (const { stamp, day, why } of cases.stamps) {
      const { info } = readNote("inbox/t.md", "", `---\ntitle: T\ntags: [task]\nprops:\n  due: "${stamp}"\n---\n`);
      expect(new Vault([info]).tasks(false)[0]!.due ?? null, `${stamp}: ${why}`).toBe(day?.[zone] ?? null);
    }
  }));

  it("counts days on the calendar", here(() => {
    for (const { from, days, to, why } of cases.steps) {
      expect(addDays(from, days), why).toBe(to);
      expect(daysBetween(from, to), why).toBe(days);
    }
  }));

  it("puts stamps in order by their moment, a day alone at its midnight here", here(() => {
    const moments = cases.moments.map(momentOf);
    expect([...moments].sort((a, b) => a - b)).toEqual(moments);
    expect(new Set(moments).size).toBe(moments.length);
    expect(momentOf("2026-12-24")).toBe(new Date(2026, 11, 24).getTime());
    expect(momentOf("soon")).toBe(0);
  }));

  it("knows when the day changes, on long and short days too", here(() => {
    for (const day of ["2026-12-24", "2026-03-08", "2026-11-01"]) {
      const late = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8)), 0, 30);
      const next = new Date(late.getTime() + msToMidnight(late));
      expect([dayOf(next), next.getHours()]).toEqual([addDays(day, 1), 0]);
    }
  }));
});
