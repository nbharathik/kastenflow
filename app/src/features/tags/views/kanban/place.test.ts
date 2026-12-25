import { describe, expect, it } from "vitest";

import type { NoteMeta, TagSchema, TagView } from "../../../../lib/vault/types";
import { spotAt, type Laid } from "./gap";
import { cardAt, offsets, rangeOf } from "./heights";
import { canPlace, inOrder, placeBySort, placed } from "./place";

const note = (path: string, props: Record<string, unknown> = {}) => ({ path, id: `id-${path}`, title: path, tags: ["task"], props }) as unknown as NoteMeta;
const VIEW: TagView = { name: "Board", type: "kanban" };
const SCHEMA: TagSchema = { name: "task", color: null, properties: [{ key: "n", type: "number", options: [] }], views: [VIEW] as unknown as TagSchema["views"], path: "tags/task.yaml" };

describe("a place on the board", () => {
  it("puts the carried cards before one, or after another, in their order", () => {
    const pool = ["a", "b", "c", "d"];
    expect(placed(pool, ["d"], { before: "b", after: "a" })).toEqual(["a", "d", "b", "c"]);
    expect(placed(pool, ["a"], { before: null, after: "c" })).toEqual(["b", "c", "a", "d"]);
    expect(placed(pool, ["a", "c"], { before: "d", after: "b" })).toEqual(["b", "a", "c", "d"]);
    expect(placed(pool, ["b"], { before: "c", after: "a" })).toBeNull();
    expect(placed(pool, ["b"], { before: null, after: null })).toBeNull();
  });

  it("can be chosen only where an order by hand is kept", () => {
    const source = { schema: SCHEMA };
    expect(canPlace(VIEW, source, [note("a")])).toBe(true);
    expect(canPlace({ ...VIEW, sort: [{ key: "n", dir: "asc" }] }, source, [note("a")])).toBe(false);
    expect(canPlace({ ...VIEW, name: "Another" }, source, [note("a")])).toBe(false);
    expect(canPlace(VIEW, source, [{ ...note("a"), id: null } as unknown as NoteMeta])).toBe(false);
    const add = async () => null;
    expect(canPlace(VIEW, { ...source, add }, [])).toBe(false);
    expect(canPlace(VIEW, { ...source, add, reorder: () => {} }, [])).toBe(true);
  });

  it("is where the sort puts the card, and nowhere where a filter hides it", () => {
    const view: TagView = { ...VIEW, sort: [{ key: "n", dir: "asc" }] };
    const others = [note("a", { n: 1 }), note("b", { n: 5 })];
    expect(placeBySort(others, note("c", { n: 3 }), "status", "Done", view, SCHEMA)).toBe(1);
    expect(placeBySort(others, note("c", { n: 3 }), "status", "Done", { ...view, filter: [{ key: "status", op: "is_not", value: "Done" }] }, SCHEMA)).toBeNull();
  });

  it("keeps pages the order does not name after the others", () => {
    expect(inOrder([note("a"), note("b"), note("c")], ["c", "a"]).map((n) => n.path)).toEqual(["c", "a", "b"]);
  });

  it("does not jump to and fro: the line to pass is a card's middle, made way or not", () => {
    const list = document.createElement("div");
    const slot = (path: string, top: number, carried = false) => ({ el: document.createElement("div"), path, top, height: 60, carried });
    const laid: Laid = { list, foot: null, slots: [slot("a", 0), slot("b", 60, true), slot("c", 120)] };
    // Where it stood it stays.
    expect(spotAt(laid, 60)).toEqual({ before: "c", after: "a" });
    expect(spotAt(laid, 29)).toEqual({ before: "a", after: null });
    expect(spotAt(laid, 31)).toEqual({ before: "c", after: "a" });
    expect(spotAt(laid, 91)).toEqual({ before: null, after: "c" });
    expect(spotAt({ ...laid, slots: [] }, 10)).toEqual({ before: null, after: null });
  });
});

describe("a column that draws what is in view", () => {
  const tops = offsets([50, 100, 50, 100]);
  it("finds the card at a height, and those around the view", () => {
    expect(tops).toEqual([0, 50, 150, 200, 300]);
    expect([0, 49, 50, 199, 999].map((y) => cardAt(tops, y))).toEqual([0, 0, 1, 2, 3]);
    expect(rangeOf(tops, 60, 160, 0)).toEqual({ from: 1, to: 3 });
    expect(rangeOf(tops, 60, 160, 5)).toEqual({ from: 0, to: 4 });
    expect(rangeOf([0], 0, 100, 5)).toEqual({ from: 0, to: 0 });
  });
});
