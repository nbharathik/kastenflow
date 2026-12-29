import { describe, expect, it } from "vitest";

import { split, summarise, worstSeen, type Run } from "./report";

const run = (ms: number, marks: Record<string, number>): Run => ({
  ms,
  marks: Object.entries(marks).map(([name, startTime]) => ({ name, startTime })),
});

describe("report", () => {
  it("splits by the median gap between consecutive marks", () => {
    const runs = [
      run(50, { "open:wanted": 0, "open:read": 5, "open:read-done": 15, "open:loaded": 20, "open:painted": 50 }),
      run(70, { "open:wanted": 100, "open:read": 109, "open:read-done": 119, "open:loaded": 130, "open:painted": 170 }),
    ];
    const out = split(runs);
    expect(out["wanted→read"]).toBe(7);
    expect(out["read→read-done"]).toBe(10);
    expect(out["read-done→loaded"]).toBe(8);
  });

  it("leaves a missing pair out, not zero", () => {
    const out = split([run(10, { "open:wanted": 0, "open:read": 4, "open:ready": 8, "open:painted": 10 })]);
    expect(out["wanted→read"]).toBe(4);
    expect(out["ready→painted"]).toBe(2);
    expect(out).not.toHaveProperty("read→read-done");
    expect(out).not.toHaveProperty("loaded→editor");
  });

  it("summarises the runs", () => {
    const report = summarise("open", "dev", [run(10, {}), run(30, {}), run(20, {})]);
    expect(report).toMatchObject({ scenario: "open", env: "dev", runs: 3, median: 20, worst: 30 });
    expect(report.longTasks).toEqual({ count: 0, worst: 0 });
  });

  it("reports the worst that any run saw, so that one bad opening is not lost in the middle", () => {
    const runs = [{ ...run(10, {}), seen: { emptyMs: 0, shift: 0.00004, updates: 2 } }, { ...run(12, {}), seen: { emptyMs: 33.34, shift: 0.0123456, updates: 1 } }, run(9, {})];
    expect(summarise("open", "dev", runs).seen).toEqual({ emptyMs: 33.3, shift: 0.0123, updates: 2 });
    expect(worstSeen([run(10, {})])).toBeUndefined();
  });
});
