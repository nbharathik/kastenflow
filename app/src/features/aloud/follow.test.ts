import { expect, it } from "vitest";

import { inSight, scrollFor } from "./follow";

const view = { top: 100, bottom: 700 };

it("leaves the page still while the sentence is well in view", () => {
  expect(scrollFor({ top: 200, bottom: 240 }, view)).toBe(0);
});

it("brings a sentence near an edge a third of the way down", () => {
  expect(scrollFor({ top: 640, bottom: 680 }, view)).toBe(340);
  expect(scrollFor({ top: 20, bottom: 40 }, view)).toBe(-280);
});

it("knows a sentence the person scrolled away from", () => {
  expect(inSight({ top: 20, bottom: 90 }, view)).toBe(false);
  expect(inSight({ top: 20, bottom: 140 }, view)).toBe(true);
});
