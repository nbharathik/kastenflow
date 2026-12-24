import { describe, expect, it } from "vitest";

import { INBOX, JOURNAL, NO_FILTERS, PAGES } from "../library/filters";
import { savedQuery, savedSearch } from "./from-search";

describe("savedSearch", () => {
  it("keeps the words typed and nothing else when no filter is set", () => {
    expect(savedSearch("  slip box ", NO_FILTERS)).toEqual({ edits: { query: "slip box" }, name: "slip box", dropped: [] });
    expect(savedSearch("", NO_FILTERS)).toEqual({ edits: { query: "" }, name: "Saved search", dropped: [] });
  });

  it("turns the filters into the search box's own words", () => {
    const saved = savedSearch("photos", { ...NO_FILTERS, kind: "card", place: "photo-organiser", tag: "capture" });
    expect(saved.edits).toEqual({ query: "photos type:card project:photo-organiser #capture" });
    expect(saved.dropped).toEqual([]);
    expect(savedSearch("", { ...NO_FILTERS, place: JOURNAL }).edits.query).toBe("type:journal");
  });

  it("keeps a preset as a relative span, so the collection moves with the days", () => {
    expect(savedSearch("", { ...NO_FILTERS, updated: "week" }).edits).toEqual({ query: "", when: { updated: "this-week" } });
    expect(savedSearch("", { ...NO_FILTERS, updated: "today", created: "last-month" }).edits.when).toEqual({ updated: "today", created: "last-month" });
    expect(savedSearch("", { ...NO_FILTERS, updated: "last-week" }).edits).toEqual({ query: "", when: { updated: "last-week" } });
    expect(savedSearch("", { ...NO_FILTERS, updated: "month" }).edits.when).toEqual({ updated: "this-month" });
  });

  it("writes a chosen month and a range as the days they are", () => {
    expect(savedSearch("", { ...NO_FILTERS, updated: "month:2026-09" }).edits).toEqual({ query: "updated:2026-09" });
    expect(savedSearch("x", { ...NO_FILTERS, created: "range:2026-09-01..2026-09-15" }).edits).toEqual({ query: "x created:2026-09-01..2026-09-15" });
    expect(savedSearch("", { ...NO_FILTERS, created: "range:2026-09-01.." }).edits.query).toBe("created:2026-09-01..");
  });

  it("says what a collection cannot hold", () => {
    const saved = savedSearch("", { ...NO_FILTERS, noBoard: true, orphans: true, place: INBOX });
    expect(saved.dropped).toEqual(["the Inbox", "“on no board”", "“no links in or out”"]);
    expect(saved.edits.query).toBe("");
    expect(savedSearch("", { ...NO_FILTERS, place: PAGES }).dropped).toEqual(["Pages that are in no project"]);
  });

  it("names the collection by what was searched, else the tag or the project", () => {
    expect(savedSearch("", { ...NO_FILTERS, tag: "paper" }).name).toBe("#paper");
    expect(savedSearch("", { ...NO_FILTERS, place: "trip" }).name).toBe("trip");
    expect(savedSearch("x".repeat(60), NO_FILTERS).name).toHaveLength(40);
  });
});

describe("savedQuery", () => {
  it("is the text as typed", () => {
    expect(savedQuery(" #capture  updated:2026-10 ")).toEqual({ edits: { query: "#capture  updated:2026-10" }, name: "#capture  updated:2026-10", dropped: [] });
  });
});
