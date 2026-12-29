// A page that starts over and over is stopped; one that a person opens often is not.

import { describe, expect, it } from "vitest";

import { startGuard, STARTS_WITHIN_MS } from "./start-guard";

describe("the start guard", () => {
  it("stops the fourth load within fifteen seconds", () => {
    const guard = startGuard();
    guard.started(0);
    expect([100, 200, 300, 400].map((at) => guard.loaded(at))).toEqual([false, false, false, true]);
  });

  it("lets a page load again now and then", () => {
    const guard = startGuard();
    guard.started(0);
    for (let at = 0; at < 10 * STARTS_WITHIN_MS; at += STARTS_WITHIN_MS / 3) expect(guard.loaded(at), String(at)).toBe(false);
  });

  it("does not count a frame made after the one before it had loaded twice over", () => {
    const guard = startGuard();
    // Three visits to a tab: three loads, and the frames made for them are not counted again.
    for (const at of [0, 1000, 2000]) {
      expect(guard.started(at)).toBe(false);
      expect(guard.loaded(at + 100)).toBe(false);
    }
  });

  it("counts frames that are made again and again and never load", () => {
    const guard = startGuard();
    expect([0, 1, 2, 3, 4].map((at) => guard.started(at))).toEqual([false, false, false, false, true]);
  });

  it("starts from nothing when a person asks for it again", () => {
    const guard = startGuard();
    for (const at of [1, 2, 3, 4]) guard.loaded(at);
    guard.reset();
    expect(guard.loaded(5)).toBe(false);
  });
});
