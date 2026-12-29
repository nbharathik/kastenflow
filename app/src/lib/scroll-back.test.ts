import { afterEach, expect, it, vi } from "vitest";

import { holdScroll, spotIn } from "./scroll-back";

afterEach(() => vi.unstubAllGlobals());

it("counts the way back to a page from its text, so what fills in above the text does not shift it", () => {
  const box = document.createElement("div");
  const room = document.createElement("div");
  box.append(room);
  /** How tall what stands above the text is now. */
  let above = 300;
  room.getBoundingClientRect = () => ({ top: above - box.scrollTop }) as DOMRect;
  let filledIn = () => {};
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(told: () => void) {
        filledIn = told;
      }
      observe() {}
      disconnect() {
        filledIn = () => {};
      }
    },
  );
  box.scrollTop = 700;
  const spot = spotIn(box, room);

  // The page comes back, its summary not there yet: the same words are 200 further up.
  above = 100;
  box.scrollTop = 0;
  holdScroll(box, room, spot);
  expect(box.scrollTop).toBe(500);
  above = 300;
  filledIn();
  expect(box.scrollTop).toBe(700);

  // The reader moves, and the scroll is theirs.
  window.dispatchEvent(new Event("wheel"));
  box.scrollTop = 650;
  above = 350;
  filledIn();
  expect(box.scrollTop).toBe(650);
});
