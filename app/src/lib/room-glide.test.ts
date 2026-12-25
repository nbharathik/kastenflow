// What stands beside a panel glides from where it was seen: a part that kept
// its width as one piece, one that did not through what is in it.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { glideRoom, places } from "./room-glide";

/** Puts elements at a left edge and a width; `at` can be changed as a layout would. */
function stand(at: Record<string, [left: number, width: number]>) {
  for (const [id, [left, width]] of Object.entries(at)) {
    document.getElementById(id)!.getBoundingClientRect = () => ({ left, right: left + width, width, top: 10, bottom: 30, height: 20 }) as DOMRect;
  }
}

const moved: Record<string, string> = {};

beforeEach(() => {
  document.documentElement.dataset.motion = "on";
  for (const key of Object.keys(moved)) delete moved[key];
  Element.prototype.animate = vi.fn(function (this: Element, frames: Keyframe[]) {
    moved[this.id] = String(frames[0]!.translate);
    return { cancel: vi.fn() } as unknown as Animation;
  }) as never;
  document.body.innerHTML = `<main id="main"><div id="row"><span id="name">A</span><span id="end">B</span></div><div id="page"><div id="column"><p id="text">C</p></div></div><div id="web" data-glide="still"></div></main>`;
});
afterEach(() => {
  delete document.documentElement.dataset.motion;
  delete (Element.prototype as { animate?: unknown }).animate;
  document.body.innerHTML = "";
});

const main = () => document.getElementById("main")!;

describe("glideRoom", () => {
  it("moves a middle column half as far as the left edge, what is at the right not at all, and a still part never", () => {
    stand({ row: [240, 1000], name: [250, 50], end: [1190, 50], page: [240, 1000], column: [440, 600], text: [440, 600], web: [240, 1000] });
    const before = places(main());
    stand({ row: [0, 1240], name: [10, 50], page: [0, 1240], column: [320, 600], text: [320, 600], web: [0, 1240] });
    glideRoom(main(), before);
    expect(moved).toEqual({ name: "240px 0", column: "120px 0" });
  });

  it("leaves everything in its place when nothing should move", () => {
    stand({ row: [240, 1000], name: [250, 50], end: [1190, 50], page: [240, 1000], column: [440, 600], text: [440, 600] });
    const before = places(main());
    stand({ row: [0, 1240], name: [10, 50] });
    document.documentElement.dataset.motion = "off";
    glideRoom(main(), before);
    expect(moved).toEqual({});
  });
});
