import { describe, expect, it } from "vitest";

import { awayWords, findingsWords, givenName, handInWords, lengthWords, rehearsedWords } from "./words";

const today = "2026-10-07";

describe("what is said of a talk", () => {
  it("says how far off it is", () => {
    expect(["2026-10-07", "2026-10-08", "2026-10-10", "2026-10-06", "2026-10-01"].map((day) => awayWords(day, today))).toEqual(["today", "tomorrow", "in 3 days", "yesterday", "6 days ago"]);
  });
  it("holds its length against the time there is", () => {
    expect(lengthWords(17, 15)).toEqual({ text: "2 minutes too long", over: true });
    expect(lengthWords(16, 15)?.text).toBe("1 minute too long");
    expect(lengthWords(15, 15)?.text).toBe("Fits its 15 minutes");
    expect(lengthWords(12, 15)?.text).toBe("3 minutes to spare");
    expect(lengthWords(12, null)?.text).toBe("About 12 minutes");
    expect(lengthWords(null, null)).toBeNull();
  });
  it("says when it was rehearsed and how long that took", () => {
    expect(rehearsedWords(null, today)).toBe("Not rehearsed yet");
    expect(rehearsedWords({ at: new Date(2026, 9, 6, 18).getTime(), ms: 17 * 60_000 }, today)).toBe("Rehearsed yesterday, 17 minutes");
    expect(rehearsedWords({ at: new Date(2026, 9, 7, 8).getTime(), ms: 20_000 }, today)).toBe("Rehearsed today, less than a minute");
  });
  it("puts what was found on one line", () => {
    expect(findingsWords([])).toBe("");
    expect(findingsWords(["2 slides without notes", "Words on 1 slide do not fit"])).toBe("2 slides without notes, words on 1 slide do not fit");
    expect(findingsWords(["A", "B", "C", "D"])).toBe("A, b, c, 1 more thing");
  });
  it("tells what became of the file asked for", () => {
    const asked = { file: "a.pdf", by: "2026-10-08" };
    expect(handInWords(asked, today, "m")).toMatch(/^a\.pdf to hand in by .*, tomorrow$/);
    const made = { ...asked, at: "2026-10-06T10:00:00Z", mark: "m" };
    expect(handInWords(made, today, "m")).not.toMatch(/changed/);
    expect(handInWords(made, today, "other")).toMatch(/, changed since$/);
    expect(handInWords(made, today, null)).not.toMatch(/changed/);
  });
  it("names the version that was given", () => {
    expect(givenName({ day: "2026-10-09", place: "Room 4", audience: "the committee" })).toMatch(/^Given .*2026.*, Room 4, for the committee$/);
  });
});
