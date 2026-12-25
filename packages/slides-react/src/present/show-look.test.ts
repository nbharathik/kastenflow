import { describe, expect, it, vi } from "vitest";

import { applyLook, readLook } from "./show-look.ts";
import { readMessage } from "./sync.ts";

describe("what the presenter's toolbar may ask of the show", () => {
  it("reads only the settings it knows, and nothing when there are none", () => {
    expect(readLook({ white: true, loop: false, auto: 5, numbers: true, cursor: true, fullscreen: true })).toEqual({ white: true, loop: false, auto: 5, numbers: true, cursor: true, fullscreen: true });
    expect(readLook({ white: "yes", auto: -1, bogus: 1 })).toBeNull();
    expect(readLook({ auto: 99999 })).toBeNull();
    expect(readLook(null)).toBeNull();
    expect(readLook({ white: true, bogus: 1 })).toEqual({ white: true });
  });

  it("travels as a message of its own, and a bad one is dropped", () => {
    expect(readMessage({ type: "look", look: { loop: true } })).toEqual({ type: "look", look: { loop: true } });
    expect(readMessage({ type: "look", look: { loop: 3 } })).toBeNull();
  });

  it("is applied to the show for this showing, through reveal.js and the page", () => {
    const configure = vi.fn();
    const white = vi.fn();
    const fullscreen = vi.fn();
    const stage = document.createElement("div");
    const to = { reveal: { configure }, stage, chrome: { white, fullscreen }, onEnded: vi.fn() };
    applyLook({ white: true, fullscreen: true, numbers: true, loop: true, auto: 4, cursor: true }, to);
    expect(white).toHaveBeenCalledWith(true);
    expect(fullscreen).toHaveBeenCalledTimes(1);
    expect(configure).toHaveBeenCalledWith({ slideNumber: "c/t" });
    expect(configure).toHaveBeenCalledWith({ loop: true });
    expect(configure).toHaveBeenCalledWith({ autoSlide: 4000 });
    expect(stage.classList.contains("ks-show-nocursor")).toBe(true);
    applyLook({ numbers: false, cursor: false, auto: 0 }, to);
    expect(configure).toHaveBeenCalledWith({ slideNumber: false });
    expect(configure).toHaveBeenCalledWith({ autoSlide: 0 });
    expect(stage.classList.contains("ks-show-nocursor")).toBe(false);
  });
});
