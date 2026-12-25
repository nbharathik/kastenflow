// The cases the desktop app and its core are held to as well: what day a stamp
// names, in the zone this test runs in.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { dayOfStamp } from "./dates";
import { readNote } from "./note";
import { Vault } from "./vault";

interface Case {
  stamp: string;
  day?: Partial<Record<(typeof ZONES)[number], string>> | null;
  why: string;
}

const cases = JSON.parse(readFileSync(join(import.meta.dirname, "../../../../fixtures/days/days.json"), "utf8")) as { stamps: Case[] };
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONES = ["UTC", "Pacific/Kiritimati", "America/Los_Angeles"] as const;
const here = ZONES.find((z) => z === (process.env.TZ ?? zone));

describe("days", () => {
  it.runIf(here)("names the day a stamp was written on", () => {
    for (const { stamp, day, why } of cases.stamps) expect(dayOfStamp(stamp), `${stamp} in ${here}: ${why}`).toBe(day?.[here!] ?? null);
  });

  it.runIf(here)("gives a to-do the day its stamp names", () => {
    for (const { stamp, day, why } of cases.stamps) {
      const { info } = readNote("inbox/t.md", "", `---\ntitle: T\ntags: [task]\nprops:\n  due: "${stamp}"\n---\n`);
      expect(new Vault([info]).tasks(false)[0]!.due ?? null, `${stamp}: ${why}`).toBe(day?.[here!] ?? null);
    }
  });
});
