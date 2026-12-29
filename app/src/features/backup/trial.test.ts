import { describe, expect, it } from "vitest";

import { triedWords } from "./trial";

const at = new Date(2027, 0, 3, 12).getTime();
const trial = { at, from: "backup", files: 1204, changed: 0, problems: [] } as const;
const found = { ...trial, problems: [] as string[] };

describe("the line about a tried backup", () => {
  it("says the day, how many files and that all are there", () => {
    expect(triedWords(found, at)).toBe("Tried today: 1,204 files, all there.");
    const later = triedWords(found, new Date(2027, 1, 1).getTime());
    expect(later).toMatch(/^Tried on .*3.*: 1,204 files, all there\.$/);
    expect(later).not.toContain("2027");
    expect(triedWords(found, new Date(2028, 1, 1).getTime())).toContain("2027");
  });

  it("says what changed since, and that something is missing", () => {
    expect(triedWords({ ...found, changed: 3 }, at)).toContain("all there (3 changed here since)");
    expect(triedWords({ ...found, from: "file", problems: ["a.md did not come back"] }, at)).toBe("Backup file tried today: 1,204 files came back, and something is missing.");
  });
});
