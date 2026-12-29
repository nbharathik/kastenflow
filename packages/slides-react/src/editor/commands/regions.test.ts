// The places F6 moves between: their order, the ones not shown skipped, and the wrap at either end.

import { describe, expect, it } from "vitest";

import { REGION_ORDER, leavesRegions, nextRegion, type RegionName } from "./regions.ts";

describe("the order of the regions", () => {
  it("runs from the toolbar to the filmstrip, the slide, the notes and the side panel", () => {
    expect(REGION_ORDER).toEqual(["toolbar", "filmstrip", "slide", "notes", "panel"]);
  });
});

describe("nextRegion", () => {
  const all: RegionName[] = [...REGION_ORDER];

  it("goes on to the next one, and Shift goes back", () => {
    expect(nextRegion(all, "slide", false)).toBe("notes");
    expect(nextRegion(all, "slide", true)).toBe("filmstrip");
  });

  it("wraps from the last to the first and from the first to the last", () => {
    expect(nextRegion(all, "panel", false)).toBe("toolbar");
    expect(nextRegion(all, "toolbar", true)).toBe("panel");
  });

  it("skips the regions that are not shown", () => {
    const shown: RegionName[] = ["toolbar", "slide", "panel"];
    expect(nextRegion(shown, "toolbar", false)).toBe("slide");
    expect(nextRegion(shown, "slide", false)).toBe("panel");
    expect(nextRegion(shown, "slide", true)).toBe("toolbar");
  });

  it("does not depend on the order the shown ones are listed in", () => {
    expect(nextRegion(["panel", "toolbar", "slide"], "toolbar", false)).toBe("slide");
  });

  it("starts at the first going forward and at the last going back when the focus is in none of them", () => {
    expect(nextRegion(all, null, false)).toBe("toolbar");
    expect(nextRegion(all, null, true)).toBe("panel");
    // A region that is not shown now counts as none.
    expect(nextRegion(["toolbar", "slide"], "notes", false)).toBe("toolbar");
  });

  it("stays on the only region there is, and finds none when nothing is shown", () => {
    expect(nextRegion(["slide"], "slide", false)).toBe("slide");
    expect(nextRegion([], "slide", false)).toBeNull();
  });
});

describe("leavesRegions", () => {
  it("hands the focus on past the last region that shows, and back before the first", () => {
    const shown: RegionName[] = ["toolbar", "slide"];
    expect(leavesRegions(shown, "slide", false)).toBe(true);
    expect(leavesRegions(shown, "slide", true)).toBe(false);
    expect(leavesRegions(shown, "toolbar", true)).toBe(true);
    expect(leavesRegions(shown, null, false)).toBe(false);
  });
});
