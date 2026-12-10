import { describe, expect, it } from "vitest";

import { heapMb, median, p95, worst } from "./measure";

describe("measure", () => {
  it("takes the median of odd and even lists", () => {
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
    expect(median([])).toBe(0);
  });

  it("takes p95 by nearest rank", () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(p95(values)).toBe(95);
    expect(p95([7])).toBe(7);
    expect(p95([])).toBe(0);
  });

  it("finds the worst", () => {
    expect(worst([1, 9, 3])).toBe(9);
    expect(worst([])).toBe(0);
  });

  it("has no heap where performance.memory is missing", () => {
    expect(heapMb()).toBeNull();
  });
});
