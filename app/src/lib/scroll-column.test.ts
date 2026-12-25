import { afterEach, expect, it, vi } from "vitest";

import { scrollAcross, scrollBack } from "./scroll-column";

afterEach(() => vi.unstubAllGlobals());

/** A column that cannot scroll further than `room` allows, and what tells of its growing. */
function column(room: number) {
  let grown = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(told: () => void) {
        grown = told;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  let top = 0;
  const el = document.createElement("div");
  Object.defineProperty(el, "scrollTop", { get: () => top, set: (to: number) => (top = Math.min(to, room)) });
  return { el, disconnect, grow: (to: number) => ((room = to), grown()) };
}

it("goes back to where a column was left, also when the last of it comes in later", () => {
  const { el, grow, disconnect } = column(335);
  scrollBack(el, 387);
  expect(el.scrollTop).toBe(335);
  grow(500);
  expect(el.scrollTop).toBe(387);
  expect(disconnect).toHaveBeenCalled();
});

it("leaves a column alone that was scrolled since", () => {
  const { el, grow } = column(335);
  scrollBack(el, 387);
  el.scrollTop = 100;
  grow(500);
  expect(el.scrollTop).toBe(100);
});

it("brings a tab in sight sideways, and leaves alone one that is", () => {
  const box = (left: number, right: number) => {
    const el = document.createElement("div");
    el.getBoundingClientRect = () => ({ left, right }) as DOMRect;
    return el;
  };
  const row = box(100, 300);
  scrollAcross(box(150, 200), row);
  expect(row.scrollLeft).toBe(0);
  scrollAcross(box(280, 340), row);
  expect(row.scrollLeft).toBe(40);
  scrollAcross(box(80, 120), row);
  expect(row.scrollLeft).toBe(20);
});
