// What is said when Tab moves the selection: the kind, the place in the order, and the words of the object.

import type { Element } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import { plainText, shape, textBox } from "../factory.ts";
import { selectionLine } from "./announce.ts";

const BOX = { x: 0, y: 0, w: 100, h: 50 };

describe("selectionLine", () => {
  it("names the kind, the place and the words", () => {
    expect(selectionLine(textBox(BOX, "Quarterly results"), 2, 5)).toBe("Text box 2 of 5: Quarterly results");
  });

  it("says only the kind and the place when there are no words", () => {
    expect(selectionLine(textBox(BOX), 1, 3)).toBe("Text box 1 of 3");
    expect(selectionLine(shape("rect", BOX), 3, 3)).toBe("Shape 3 of 3");
  });

  it("reads the words of a shape too", () => {
    const goal = { ...shape("rect", BOX), text: plainText("Goal") } as Element;
    expect(selectionLine(goal, 1, 2)).toBe("Shape 1 of 2: Goal");
  });

  it("keeps to 80 characters", () => {
    const line = selectionLine(textBox(BOX, "word ".repeat(60)), 12, 40);
    expect(line.length).toBeLessThanOrEqual(80);
    expect(line.startsWith("Text box 12 of 40: word word")).toBe(true);
    expect(line.endsWith("…")).toBe(true);
  });

  it("uses the first line of several", () => {
    expect(selectionLine(textBox(BOX, "First line\nSecond line"), 1, 1)).toBe("Text box 1 of 1: First line");
  });
});
