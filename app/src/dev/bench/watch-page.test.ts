import { describe, expect, it } from "vitest";

import { emptyTime } from "./watch-page";

describe("emptyTime", () => {
  it("is nothing while a page's text stands there", () => {
    const at = emptyTime(100, true);
    expect(at(116, true)).toBe(0);
    expect(at(1000, true)).toBe(0);
  });

  it("counts from the frame that showed no text to the one that has it, however long the frame took", () => {
    const at = emptyTime(0, true);
    expect(at(16, false)).toBe(0);
    expect(at(516, true)).toBe(500);
    expect(at(532, false)).toBe(500);
    expect(at(548, false)).toBe(516);
  });

  it("counts from the start when nothing stood there then", () => {
    expect(emptyTime(0, false)(40, true)).toBe(40);
  });
});
