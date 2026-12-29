import { describe, expect, it } from "vitest";

import { mergeFills } from "./use-formulas-of";

describe("calculated values of pages with several tags", () => {
  const trips = { values: { "a.md": { left: 3, total: 9 }, "b.md": { left: 1 } }, problems: { "b.md": { total: "No price" } } };
  const tasks = { values: { "a.md": { left: 8, late: true } }, problems: {} };

  it("are laid together, the first tag's where two have one", () => {
    expect(mergeFills([trips, tasks], new Set(["left", "total", "late"]))).toEqual({ values: { "a.md": { left: 3, total: 9, late: true }, "b.md": { left: 1 } }, problems: { "b.md": { total: "No price" } } });
  });

  it("leave out what is no formula in the view", () => {
    expect(mergeFills([trips, tasks], new Set(["late"]))).toEqual({ values: { "a.md": { late: true } }, problems: {} });
  });
});
