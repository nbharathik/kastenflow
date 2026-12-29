import { describe, expect, it } from "vitest";

import { putInOrder, stacked } from "./stacking";

const list = (ids: string) => [...ids].map((id) => ({ id }));
const names = (nodes: { id: string }[]) => nodes.map((n) => n.id).join("");
/** "g" and "h" are sections. */
const isSection = (n: { id: string }) => n.id === "g" || n.id === "h";

describe("what lies on top of what", () => {
  it("goes to the front and the back, a section behind the cards", () => {
    expect(names(stacked(list("gabc"), ["a", "b"], "front", isSection))).toBe("gcab");
    expect(names(stacked(list("gabc"), ["c"], "back", isSection))).toBe("gcab");
    expect(names(stacked(list("ghab"), ["g"], "front", isSection))).toBe("hgab");
    expect(names(stacked(list("ghab"), ["h"], "back", isSection))).toBe("hgab");
  });

  it("goes back to how it was, leaving what came since in its place", () => {
    expect(names(stacked(list("gcabx"), [..."gabc"], "order", isSection))).toBe("gabcx");
  });

  it("puts things back after the nearest one still there", () => {
    expect(names(putInOrder(list("gc"), list("ba"), [..."gabc"]))).toBe("gabc");
    expect(names(putInOrder(list("cx"), list("a"), [..."gabc"]))).toBe("acx");
  });
});
