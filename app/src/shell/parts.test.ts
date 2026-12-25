// F6: what takes the keyboard is brought into view, a part itself is not scrolled.

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { goToPart, watchParts } from "./parts";

let stop = () => {};
const shown: Element[] = [];

beforeEach(() => {
  document.body.innerHTML = '<nav aria-label="Sidebar"><a href="#a">A</a><a href="#b">B</a></nav><div class="kasten-pane"><div data-scroll-root></div></div>';
  Element.prototype.checkVisibility ??= () => true;
  vi.spyOn(Element.prototype, "checkVisibility").mockReturnValue(true);
  vi.spyOn(Element.prototype, "getClientRects").mockReturnValue([{}] as never);
  shown.length = 0;
  Element.prototype.scrollIntoView = function scrollIntoView() {
    shown.push(this);
  };
  stop = watchParts();
});
afterEach(() => {
  stop();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

it("shows the row it goes back to, though it was scrolled away since", () => {
  const [, b] = document.querySelectorAll("a");
  b!.focus();
  goToPart(1);
  expect(document.activeElement).toBe(document.querySelector("[data-scroll-root]"));
  shown.length = 0;
  goToPart(1);
  expect(document.activeElement).toBe(b);
  expect(shown).toEqual([b]);
});
