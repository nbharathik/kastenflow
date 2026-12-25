import { describe, expect, it } from "vitest";

import { hasFilter, onlyProject, readFilters, toggleTag, withChanged, withFilter, without, wordsOf } from "./query-edit";

const TODAY = "2026-10-14";

describe("the filters in a search", () => {
  it("are read from the words typed", () => {
    expect(readFilters('tent type:card project:trip #Travel tag:gear updated:this-week "type:page"', TODAY)).toEqual({ kind: "card", project: "trip", tags: ["travel", "gear"], changed: "week", by: null });
    expect(readFilters("by:agent", TODAY).by).toBe("agent");
    expect(readFilters("just words: and more", TODAY)).toEqual({ kind: null, project: null, tags: [], changed: "any", by: null });
  });

  it("read days as a preset, a month or a range", () => {
    const changed = (query: string) => readFilters(query, TODAY).changed;
    expect(changed("updated:last-month")).toBe("last-month");
    expect(changed("updated:2026-09")).toBe("month:2026-09");
    expect(changed("updated:2026-09-01..2026-09-15")).toBe("range:2026-09-01..2026-09-15");
    expect(changed("updated:last-7-days")).toBe("range:2026-10-08..2026-10-14");
    // Both leave out their own day.
    expect(changed("after:2026-09-01 before:2026-09-15")).toBe("range:2026-09-02..2026-09-14");
    expect(changed("after:2026-09-01")).toBe("range:2026-09-02..");
    expect(changed("updated:someday")).toBe("any");
  });

  it("are written into the words and taken out again", () => {
    const query = withFilter('"blue tent" pegs', "type", "card");
    expect(query).toBe('"blue tent" pegs type:card');
    expect(withFilter(query, "type", "page")).toBe('"blue tent" pegs type:page');
    expect(withFilter(query, "type", null)).toBe('"blue tent" pegs');
    expect(withFilter("", "project", "my trip")).toBe('project:"my trip"');
    expect(readFilters('project:"my trip"').project).toBe("my trip");
  });

  it("take one tag at a time", () => {
    expect(toggleTag("tent", "gear")).toBe("tent tag:gear");
    expect(toggleTag("#travel tent tag:gear", "Travel")).toBe("tent tag:gear");
    expect(without("#travel tent tag:gear", ["tag"])).toBe("tent");
  });

  it("put days in place of any typed before", () => {
    expect(withChanged("tent after:2026-01-01 before:2026-02-01", "week")).toBe("tent updated:this-week");
    expect(withChanged("tent", "month:2026-09")).toBe("tent updated:2026-09");
    expect(withChanged("tent", "range:2026-09-01..")).toBe("tent updated:2026-09-01..");
    expect(withChanged("updated:today tent", "any")).toBe("tent");
  });

  it("leave the words for a new page and a replace", () => {
    expect(wordsOf('"blue tent" tag:gear pegs on:2026')).toBe("blue tent pegs");
    expect(onlyProject("tent project:trip")).toBe("trip");
    expect(onlyProject("tent project:trip tag:gear")).toBeNull();
    expect(hasFilter("tent")).toBe(false);
    expect(hasFilter("tent #gear")).toBe(true);
  });
});
