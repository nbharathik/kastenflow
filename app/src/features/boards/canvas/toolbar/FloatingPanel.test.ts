import { expect, it } from "vitest";

import { placePanel } from "./FloatingPanel";

const room = { width: 1000, height: 600 };
const at = (top: number, left = 500) => ({ left, top, width: 30, height: 30 });

it("opens on the side asked for, or on the other when only that has room", () => {
  const menu = { width: 200, height: 270 };
  expect(placePanel(at(400), menu, room, "above")).toEqual({ left: 415, top: 122, side: "above" });
  expect(placePanel(at(110), menu, room, "above")).toEqual({ left: 415, top: 148, side: "below" });
  expect(placePanel(at(500), menu, room, "below").side).toBe("above");
});

it("stays inside the window when it fits on neither side, or at its edge", () => {
  const tall = { width: 200, height: 560 };
  const { top } = placePanel(at(300), tall, room, "above");
  expect(top).toBeGreaterThanOrEqual(8);
  expect(top + tall.height).toBeLessThanOrEqual(592);
  expect(placePanel(at(400, 5), tall, room, "above").left).toBe(8);
});
