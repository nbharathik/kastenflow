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

it("scrolls to hold a header that had stuck to the top of the view", async () => {
  const { glideFold } = await import("./fold-glide");
  document.body.innerHTML = `<div data-scroll-root><section><button aria-expanded="true">Group</button></section><p data-testid="after">After</p></div>`;
  const root = document.querySelector<HTMLElement>("[data-scroll-root]")!;
  const box = root.querySelector("section")!;
  root.scrollTop = 500;
  let open = true;
  // Its rows took 800 px, and the header stuck at 40 while they went by.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const head = open ? 40 : 0 - root.scrollTop;
    const top = this.tagName === "BUTTON" ? head : this.dataset.testid === "after" ? (open ? 840 : 40) - root.scrollTop : -root.scrollTop;
    return { top, bottom: top + 40, left: 0, width: 100, height: 40 } as DOMRect;
  });
  glideFold(box, false, () => (open = false));
  // jsdom scrolls past the start of a page; a browser would stop there and slide the rest.
  expect(root.scrollTop).toBe(-40);
  expect(seen).toEqual([["after", { translate: "0 260px" }]]);
  document.body.innerHTML = "";
});

it("looks no further than the view on a page of thousands", async () => {
  const { glideFold } = await import("./fold-glide");
  document.body.innerHTML = `<div data-scroll-root><section></section>${"<p></p>".repeat(5000)}</div>`;
  let read = 0;
  let open = false;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    read++;
    const at = this.tagName === "P" ? 40 + [...this.parentElement!.children].indexOf(this) * 40 + (open ? 100 : 0) : 0;
    return { top: at, bottom: at + 40, left: 0, width: 100, height: 40 } as DOMRect;
  });
  glideFold(document.querySelector("section")!, true, () => (open = true));
  expect(read).toBeLessThan(100);
  expect(seen.length).toBeGreaterThan(5);
  document.body.innerHTML = "";
});
