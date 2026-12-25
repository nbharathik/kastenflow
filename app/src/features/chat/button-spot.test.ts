import { describe, expect, it } from "vitest";
import { liftOver } from "./button-spot";

// The button stands in an area of 1000 × 700: from 944 to 984 across, from 644 to 684 down.
const over = (left: number, right: number, top: number, bottom: number) => liftOver([{ left, right, top, bottom }], 1000, 700);

describe("how far the AI button moves up", () => {
  it("stays where it is when nothing is under it", () => {
    expect(liftOver([], 1000, 700)).toBe(0);
    expect(over(300, 700, 640, 690)).toBe(0);
    expect(over(900, 1000, 100, 140)).toBe(0);
  });
  it("stands clear above a bar that reaches the corner", () => {
    const up = over(600, 960, 650, 690);
    expect(684 - up).toBeLessThanOrEqual(650);
  });
  it("does not move for a bar that is not drawn", () => {
    expect(over(0, 0, 0, 0)).toBe(0);
  });
});
