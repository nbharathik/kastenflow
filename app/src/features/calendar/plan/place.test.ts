// The words of a to-do's day and hour, and where a drop on the hours lands.

import { describe, expect, it } from "vitest";

import { withDayAndTime } from "../../../lib/repeat";
import { clockOf, dropTime, HOUR_PX, stepTime } from "../external/hours";

describe("a to-do's day and hour in its own line", () => {
  it.each([
    ["Call Ana", "14:00", "Call Ana @2026-12-28 14:00"],
    ["Call Ana @2026-12-24 09:30 #work", "14:00", "Call Ana @2026-12-28 14:00 #work"],
    ["Call Ana @2026-12-24 9:30 #work", null, "Call Ana @2026-12-28 #work"],
    ["Call Ana [[2026-12-24|Eve]] about [[Trip]]", "08:00", "Call Ana [[2026-12-28]] 08:00 about [[Trip]]"],
    ["Pay 📅 2026-12-24", "08:00", "Pay @2026-12-28 08:00"],
    ["Pay 📅 2026-12-24", null, "Pay 📅 2026-12-28"],
    ["Water every monday @2026-12-21", "07:15", "Water every monday @2026-12-28 07:15"],
  ])("%s at %s", (text, at, out) => expect(withDayAndTime(text, "2026-12-28", at)).toBe(out));

  it("takes no hour and no day that is none", () => {
    expect(withDayAndTime("Call", "2026-12-28", "25:00")).toBeNull();
    expect(withDayAndTime("Call", "2026-02-30", "14:00")).toBeNull();
  });
});

describe("times on the hours", () => {
  it("drops on the half hour under the pointer, within the day", () => {
    expect(clockOf(dropTime(14 * HOUR_PX + 3))).toBe("14:00");
    expect(clockOf(dropTime(14.6 * HOUR_PX))).toBe("14:30");
    expect(clockOf(dropTime(-5))).toBe("00:00");
    expect(clockOf(dropTime(30 * HOUR_PX))).toBe("23:30");
  });

  it("steps by quarters and stays in the day", () => {
    expect(clockOf(stepTime(14 * 60, 1))).toBe("14:15");
    expect(clockOf(stepTime(14 * 60 + 5, -1))).toBe("14:00");
    expect(stepTime(0, -1)).toBe(0);
    expect(clockOf(stepTime(1435, 1))).toBe("23:45");
  });
});
