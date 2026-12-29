import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { moveSelection, startSelecting } from "./keyboard-selection";

// Two columns of two lines, each line a loose span; a letter is 10 px wide.
const LINES = [
  { text: "one two", left: 0, top: 0 },
  { text: "three four", left: 0, top: 20 },
  { text: "five six", left: 200, top: 0 },
  { text: "seven", left: 200, top: 20 },
];
let sheet: HTMLElement;
const rect = (left: number, top: number, width: number) => ({ left, top, right: left + width, bottom: top + 12, width, height: 12 }) as DOMRect;

beforeEach(() => {
  sheet = document.createElement("div");
  sheet.innerHTML = `<div class="textLayer">${LINES.map((line) => `<span>${line.text}</span><br>`).join("")}</div>`;
  document.body.append(sheet);
  const line = (node: Node) => LINES.find((l) => l.text === node.textContent)!;
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const { left, top, text } = line(this);
    return rect(left, top, text.length * 10);
  });
  Range.prototype.getBoundingClientRect = function () {
    const { left, top } = line(this.startContainer);
    return rect(left + this.startOffset * 10, top, (this.endOffset - this.startOffset) * 10);
  };
});
afterEach(() => {
  sheet.remove();
  delete (Range.prototype as { getBoundingClientRect?: unknown }).getBoundingClientRect;
  vi.restoreAllMocks();
});

const now = () => window.getSelection()!.toString();
const press = (keys: string, grow = false) => keys.split(" ").forEach((key) => moveSelection(sheet, `Arrow${key}`, grow));

describe("selecting by keys", () => {
  it("starts at the first word in view, or at a point", () => {
    expect(startSelecting(sheet, { top: 0 })).toBe(true);
    expect(now()).toBe("one");
    startSelecting(sheet, { top: 15 });
    expect(now()).toBe("three");
    startSelecting(sheet, { top: 0, left: 40 });
    expect(now()).toBe("two");
    expect(startSelecting(sheet, { top: 500 })).toBe(false);
  });

  it("goes from word to word over the lines, and down and up its column", () => {
    startSelecting(sheet, { top: 0 });
    press("Right");
    expect(now()).toBe("two");
    press("Right");
    expect(now()).toBe("three");
    press("Up Right Down");
    expect(now()).toBe("four");
    // After the column's last line comes the next column.
    press("Down");
    expect(now()).toBe("five");
    press("Left Left Left Left Left");
    expect(now()).toBe("one");
  });

  it("grows and shrinks from the word it began at, both ways", () => {
    startSelecting(sheet, { top: 0 });
    press("Right Right");
    press("Right", true);
    expect(now()).toBe("three four");
    press("Left Left", true);
    expect(now().replace(/\s+/g, "")).toBe("twothree");
    press("Left", true);
    expect(now().replace(/\s+/g, "")).toBe("onetwothree");
  });
});
