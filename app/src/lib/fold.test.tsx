// What is under a fold stands at its new place at once, and a header that had stuck to the top is held there.

import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { Disclosure } from "../ui/Disclosure";
import { holding } from "./fold";

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = "";
  delete document.documentElement.dataset.motion;
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
});

it("moves nothing step by step, also where motion is on", async () => {
  document.documentElement.dataset.motion = "on";
  const animate = vi.fn();
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
  render(
    <div data-scroll-root>
      <Disclosure title="More">Words</Disclosure>
      <p>After</p>
    </div>,
  );
  screen.getByRole("button").click();
  await screen.findByText("Words");
  expect(animate).not.toHaveBeenCalled();
});

/** A group of 800 px whose header sticks at 40 while its rows go by, on a page scrolled to 500. */
function stuck(): { root: HTMLElement; head: () => HTMLElement; shut: () => void } {
  document.body.innerHTML = `<div data-scroll-root><section><button aria-expanded="true">Group</button></section></div>`;
  const root = document.querySelector<HTMLElement>("[data-scroll-root]")!;
  root.scrollTop = 500;
  let open = true;
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as unknown as DOMRectList);
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    return { top: this.tagName === "BUTTON" && open ? 40 : -root.scrollTop } as DOMRect;
  });
  return { root, head: () => root.querySelector("button")!, shut: () => void (open = false) };
}

it("scrolls to hold a header that had stuck to the top of the view", () => {
  const { root, head, shut } = stuck();
  holding(head, shut);
  // jsdom scrolls past the start of a page; a browser would stop there.
  expect(root.scrollTop).toBe(-40);
});

it("holds nothing in a tab that is not shown", () => {
  const { root, head, shut } = stuck();
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([] as unknown as DOMRectList);
  holding(head, shut);
  expect(root.scrollTop).toBe(500);
});
