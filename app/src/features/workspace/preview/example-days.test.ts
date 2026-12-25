import { describe, expect, it } from "vitest";

import { isRealDay } from "../../../lib/due";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { EXAMPLE_DAY, moveDays } from "./example-days";
import { MemoryVault } from "./memory-vault";
import { loadSamples } from "./samples";

const JOURNAL = "journal/2026/2026-10-07.md";

describe("moving the example's days", () => {
  it("moves names, links, due days and times of writing together", () => {
    const files = { [JOURNAL]: "created: 2026-10-07T00:01:00\nSee [[2026-10-06|before]] and @2026-10-09 10:00.\n" };
    expect(moveDays(files, "2027-02-28")).toEqual({ "journal/2027/2027-02-28.md": "created: 2027-02-28T00:01:00\nSee [[2027-02-27|before]] and @2027-03-02 10:00.\n" });
  });

  it("goes over a leap day, a month's end and a year's end, and back", () => {
    const at = (today: string) => moveDays({ "a.md": "2026-10-06 2026-10-07 2026-10-08" }, today)["a.md"];
    expect(at("2028-02-29")).toBe("2028-02-28 2028-02-29 2028-03-01");
    expect(at("2028-03-01")).toBe("2028-02-29 2028-03-01 2028-03-02");
    expect(at("2026-12-31")).toBe("2026-12-30 2026-12-31 2027-01-01");
    expect(at("2025-01-01")).toBe("2024-12-31 2025-01-01 2025-01-02");
  });

  it("leaves what is no day alone, and everything on the day it was written for", () => {
    const text = "12026-10-07 2026-02-30 2026-10-071 v1.2.6";
    expect(moveDays({ "a.md": text }, "2027-01-01")["a.md"]).toBe(text);
    expect(moveDays({ [JOURNAL]: "2026-10-07" }, EXAMPLE_DAY)).toEqual({ [JOURNAL]: "2026-10-07" });
  });
});

describe("the example vault", () => {
  it("has a journal page for today, and its days around it", async () => {
    const files = await loadSamples("2028-02-29");
    expect(files["journal/2028/2028-02-29.md"]).toContain("@2028-02-29 11:00");
    expect(Object.keys(files).filter((p) => p.startsWith("journal/"))).toHaveLength(6);
    expect(Object.keys(files).some((p) => p.includes("2026"))).toBe(false);
  });

  it("dates its notes by what they say, not by when it was opened", async () => {
    const now = new Date(2027, 2, 10, 12).getTime();
    const vault = new MemoryVault(await loadSamples("2027-03-10"), undefined, () => now).datedAsWritten();
    const at = async (path: string) => (await vault.read(path)).meta.modified;
    expect(await at("library/good-light-for-reading.md")).toBe(Date.parse("2027-03-06T20:50:00Z"));
    expect(await at("inbox/a-shelf-for-swaps.md")).toBe(Date.parse("2027-03-09T21:40:00Z"));
    expect(await at("library/welcome-to-kasten.md")).toBe(now);
  });

  it("holds a board, a deck and a table of its own, and every link and file in it is there", async () => {
    const files = await loadSamples("2027-03-10");
    const vault = new MemoryVault(files);
    const notes = await vault.list();
    expect((await vault.boards()).map((b) => b.title)).toEqual(["Room plan"]);
    expect((await vault.decks()).map((d) => [d.title, d.slides, d.problem])).toEqual([["A reading room for the hall", 7, null]]);
    expect(notes.filter((n) => n.tags.includes("furniture"))).toHaveLength(7);
    const ids = notes.flatMap((n) => (n.id ? [n.id] : []));
    expect(new Set(ids).size).toBe(ids.length);
    const titles = new Set(notes.map((n) => n.title));
    for (const [path, text] of Object.entries(files).filter(([p]) => /^(?:projects|library|inbox|journal)\/.*\.md$/.test(p) && p !== "library/welcome-to-kasten.md")) {
      for (const [, target] of splitFrontmatter(text).body.matchAll(/\[\[([^\]|#]+)/g)) {
        expect(titles.has(target!) || isRealDay(target!) || Object.hasOwn(files, target!), `${path} links to ${target}`).toBe(true);
      }
    }
    for (const [, file] of files["projects/reading-room/boards/room-plan.canvas"]!.matchAll(/"file": "([^"]+)"/g)) expect(files[file!], file).toBeDefined();
  });
});
