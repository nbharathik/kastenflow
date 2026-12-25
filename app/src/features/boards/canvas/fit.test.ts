import { expect, it } from "vitest";

import { fitted } from "./fit";
import type { FlowNode } from "./model/flow";

const node = (id: string, x: number, hidden = false) => ({ id, position: { x, y: 0 }, width: 200, height: 100, hidden, data: {} }) as unknown as FlowNode;
const room = (offsetWidth: number, offsetHeight: number) => ({ offsetWidth, offsetHeight }) as HTMLElement;

it("shows all of a board that is seen for the first time, beside the strip of tools", () => {
  const view = fitted([node("a", 0), node("b", 5000), node("folded away", 90000, true)], room(1200, 700), false)!;
  expect(view.zoom).toBeLessThan(0.25);
  expect(view.x).toBeGreaterThanOrEqual(95);
  expect(5200 * view.zoom + view.x).toBeLessThanOrEqual(1200);
  // Few things are not blown up.
  expect(fitted([node("a", 0)], room(1200, 700), true)!.zoom).toBe(1);
});

it("waits while the board has no room to be measured in", () => {
  expect(fitted([node("a", 0)], room(0, 0), false)).toBeUndefined();
});
