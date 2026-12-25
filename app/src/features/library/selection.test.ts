import { describe, expect, it } from "vitest";

import { afterPicking, columnsIn, toggle } from "./selection";

describe("toggle", () => {
  it("adds and removes without changing the old set", () => {
    const start = new Set(["a"]);
    expect([...toggle(start, "b")]).toEqual(["a", "b"]);
    expect([...toggle(start, "a")]).toEqual([]);
    expect([...start]).toEqual(["a"]);
  });
});

describe("afterPicking", () => {
  const shown = new Set(["a", "b", "c"]);

  it("takes the picks on show and keeps those a filter hides", () => {
    expect([...afterPicking(new Set(["a", "hidden"]), shown, ["b"])]).toEqual(["hidden", "b"]);
  });

  it("lets go of the hidden ones too once those on show are let go of", () => {
    expect(afterPicking(new Set(["a", "hidden"]), shown, []).size).toBe(0);
  });

  it("keeps all of them when a filter hides the last one on show", () => {
    expect([...afterPicking(new Set(["hidden", "gone"]), shown, [])]).toEqual(["hidden", "gone"]);
  });
});

describe("columnsIn", () => {
  it("counts the cards that fit side by side, one at least", () => {
    expect([0, 224, 463, 464, 1080].map(columnsIn)).toEqual([1, 1, 1, 2, 4]);
  });
});
