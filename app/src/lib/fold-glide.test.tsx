// What is under a fold slides from where it stood, what opens fades in, and nothing moves while motion is off.

import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Disclosure } from "../ui/Disclosure";

const animate = vi.fn(function (this: HTMLElement, frames: Keyframe[]) {
  seen.push([this.dataset.testid ?? (this.dataset.foldBody === undefined ? this.tagName : "body"), frames[0]]);
  return { cancel() {} };
});
let seen: unknown[] = [];

beforeEach(() => {
  seen = [];
  document.documentElement.dataset.motion = "on";
  (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
  // The page as it would be laid out: what is after the fold stands 100 lower while it is open.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const top = this.dataset.testid === "after" && document.querySelector("[data-fold-body]") ? 130 : 30;
    return { top, bottom: top + 20, left: 0, width: 100, height: 20 } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
  delete document.documentElement.dataset.motion;
});

const page = () =>
  render(
    <div data-scroll-root>
      <Disclosure title="More">Words</Disclosure>
      <p data-testid="after">After</p>
    </div>,
  );

it("slides what is under it down and up again, and fades in what it holds", () => {
  const view = page();
  view.getByRole("button").click();
  return Promise.resolve().then(async () => {
    await vi.waitFor(() => expect(seen).toHaveLength(2));
    expect(seen).toEqual([["body", { opacity: 0, translate: "0 -4px" }], ["after", { translate: "0 -100px" }]]);
    seen = [];
    view.getByRole("button").click();
    await vi.waitFor(() => expect(seen).toEqual([["after", { translate: "0 100px" }]]));
  });
});

it("moves nothing while motion is off", async () => {
  document.documentElement.dataset.motion = "off";
  const view = page();
  view.getByRole("button").click();
  await view.findByText("Words");
  expect(seen).toEqual([]);
});
