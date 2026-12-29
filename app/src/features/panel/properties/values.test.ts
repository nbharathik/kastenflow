import { describe, expect, it } from "vitest";

import { isDate, linkFrom, propOf } from "./values";

describe("reading a note's property", () => {
  it("reads what the note sets, and never what every object has", () => {
    const props = JSON.parse('{"status": "Done", "points": 0, "none": null}') as Record<string, unknown>;
    expect(propOf(props, "status")).toBe("Done");
    expect(propOf(props, "points")).toBe(0);
    expect(propOf(props, "none")).toBeNull();
    for (const key of ["constructor", "toString", "hasOwnProperty", "__proto__"]) expect(propOf(props, key)).toBeUndefined();
  });
});

describe("a value no schema names", () => {
  it("is a day only when it is one and nothing more", () => {
    for (const day of ["2026-12-31", "2026-12-31T09:00:00Z", "2026-12-31 09:00", "2026-12-31T09:00:00.5+13:00"]) expect(isDate(day), day).toBe(true);
    for (const text of ["2026-12-31 to 2027-01-02", "2026-02-30", "2026-12", "soon", 20261231, null, ["2026-12-31"]]) expect(isDate(text), String(text)).toBe(false);
  });
});

describe("an address as people type it", () => {
  it("gets its beginning when it has none, and is left alone otherwise", () => {
    expect(linkFrom(" example.org/a?b=1 ")).toBe("https://example.org/a?b=1");
    expect(linkFrom("localhost.test:8080/x")).toBe("https://localhost.test:8080/x");
    expect(linkFrom("ana@example.org")).toBe("mailto:ana@example.org");
    for (const text of ["http://example.org", "mailto:a@b.org", "zotero://select/x", "not a link", "1.5", "word"]) expect(linkFrom(text)).toBe(text);
    expect(linkFrom("  ")).toBeNull();
  });
});
