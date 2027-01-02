// How many of its entries a view shows, and which.

import { describe, expect, it } from "vitest";

import type { NoteMeta, TagView } from "../../../lib/vault/types";
import { countOf, cutRows, firstOf, hasLimit, IN_PAGE, limitOf, withLimit } from "./entries";

const view = (more: Partial<TagView> = {}): TagView => ({ name: "Table", type: "table", ...more });
const rows = (...paths: string[]) => paths.map((path) => ({ path }) as NoteMeta);
const paths = (list: readonly NoteMeta[]) => list.map((n) => n.path).join("");

describe("how many entries a view shows", () => {
  it("is all on its own and a few in a page, until a number is chosen for either", () => {
    expect(limitOf(view(), false)).toBeNull();
    expect(limitOf(view(), true)).toBe(IN_PAGE);
    const both = view({ limit: 50, page_limit: "all" });
    expect(limitOf(both, false)).toBe(50);
    expect(limitOf(both, true)).toBeNull();
  });

  it("writes only what the view does not do anyway", () => {
    expect(withLimit(view(), false, 25)).toEqual(view({ limit: 25 }));
    expect(withLimit(view({ limit: 25 }), false, null)).toEqual(view());
    expect(withLimit(view(), true, 5)).toEqual(view({ page_limit: 5 }));
    expect(withLimit(view({ page_limit: 5 }), true, IN_PAGE)).toEqual(view());
    expect(withLimit(view({ limit: 10 }), true, null)).toEqual(view({ limit: 10, page_limit: "all" }));
  });

  it("is nothing for a calendar or a chart", () => {
    expect((["table", "kanban", "list", "gallery", "timeline", "calendar", "chart"] as const).filter((type) => !hasLimit(type))).toEqual(["calendar", "chart"]);
  });

  it("takes the first ones, and after them what was made or changed just now", () => {
    const list = ["a", "b", "c", "d", "e"];
    expect(firstOf(list, { most: 2, kept: ["d"] }, (x) => x)).toEqual(["a", "b", "d"]);
    // The same list, not a copy, when there is nothing to leave out.
    expect(firstOf(list, { most: 5, kept: [] }, (x) => x)).toBe(list);
    expect(firstOf(list, { most: Infinity, kept: [] }, (x) => x)).toBe(list);
  });
});

describe("a table's rows", () => {
  const all = rows("a", "b", "c", "d", "e", "f");

  it("are cut to the first ones, with a count of the rest", () => {
    const cut = cutRows(all, null, null, { most: 4, kept: [] });
    expect(paths(cut.rows)).toBe("abcd");
    expect(countOf(cut.counts.values())).toEqual({ total: 6, left: 2 });
  });

  it("are left as they are where all are shown", () => {
    expect(cutRows(all, null, null, { most: Infinity, kept: [] }).rows).toBe(all);
    expect(cutRows(all, null, null, { most: 6, kept: [] }).rows).toBe(all);
  });

  it("are cut in each group for itself", () => {
    const cut = cutRows(all, null, () => ["x", "x", "x", "y", "y", null], { most: 2, kept: [] });
    expect(paths(cut.rows)).toBe("abdef");
    expect([...cut.counts]).toEqual([
      ["x", { total: 3, left: 1 }],
      ["y", { total: 2, left: 0 }],
      [null, { total: 1, left: 0 }],
    ]);
  });

  it("keep what is open under them: sub-pages count as part of their row", () => {
    const meta = [0, 1, 1, 0, 0, 1].map((depth) => ({ depth }));
    const cut = cutRows(all, meta, null, { most: 1, kept: [] });
    expect(paths(cut.rows)).toBe("abc");
    expect(cut.meta).toHaveLength(3);
    expect(countOf(cut.counts.values())).toEqual({ total: 3, left: 2 });
    // One that was made just now brings the row it is under.
    expect(paths(cutRows(all, meta, null, { most: 1, kept: ["f"] }).rows)).toBe("abcef");
  });
});
