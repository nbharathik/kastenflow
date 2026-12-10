import { afterEach, describe, expect, it, vi } from "vitest";

import { clickShow, mirrorHandlers, showPointer } from "./mirror.ts";
import { readMessage } from "./sync.ts";

const box = (left: number, top: number, width: number, height: number) => () => ({ left, top, width, height }) as DOMRect;

function show() {
  document.body.innerHTML = '<div class="ks-show"><div class="reveal"><div class="slides"><section class="present"><div class="ks-show-slide"><a href="#x">link</a></div></section></div></div></div>';
  const reveal = document.querySelector(".reveal")!;
  document.querySelector(".ks-show-slide")!.getBoundingClientRect = box(100, 50, 800, 400);
  return reveal;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("the presenter's mouse", () => {
  it("says where it is as fractions of the slide, and stays quiet while the pen is in hand", () => {
    const mirror = { move: vi.fn(), click: vi.fn() };
    const element = document.createElement("div");
    element.getBoundingClientRect = box(10, 10, 200, 100);
    let busy = false;
    const handlers = mirrorHandlers(mirror, "s1", () => busy);
    handlers.onPointerMove({ clientX: 60, clientY: 85, currentTarget: element });
    expect(mirror.move).toHaveBeenLastCalledWith({ slide: "s1", x: 0.25, y: 0.75 });
    handlers.onClickCapture({ clientX: 110, clientY: 60, currentTarget: element, target: element, preventDefault: vi.fn() });
    expect(mirror.click).toHaveBeenLastCalledWith({ slide: "s1", x: 0.5, y: 0.5 });
    busy = true;
    handlers.onPointerMove({ clientX: 60, clientY: 85, currentTarget: element });
    expect(mirror.move).toHaveBeenLastCalledWith(null);
    handlers.onClickCapture({ clientX: 110, clientY: 60, currentTarget: element, target: element, preventDefault: vi.fn() });
    expect(mirror.click).toHaveBeenCalledTimes(1);
  });

  it("is drawn on the show at the same place, and clicks what is there", () => {
    const reveal = show();
    showPointer(reveal, { slide: "s1", x: 0.5, y: 0.5 });
    expect(document.querySelector<HTMLElement>(".ks-show > .ks-show-pointer")?.style.transform).toBe("translate(500px, 250px)");
    showPointer(reveal, null);
    expect(document.querySelector(".ks-show-pointer")).toBeNull();

    const link = document.querySelector("a")!;
    const clicked = vi.fn();
    link.addEventListener("click", clicked);
    document.elementFromPoint = () => link;
    clickShow(reveal, { slide: "s1", x: 0.1, y: 0.1 });
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  it("travels between the windows, and a click needs a place", () => {
    const at = { slide: "s1", x: 0.2, y: 0.3 };
    expect(readMessage({ type: "cursor", at })).toEqual({ type: "cursor", at });
    expect(readMessage({ type: "cursor", at: null })).toEqual({ type: "cursor", at: null });
    expect(readMessage({ type: "click", at })).toEqual({ type: "click", at });
    expect(readMessage({ type: "click", at: null })).toBeNull();
    expect(readMessage({ type: "cursor", at: "here" })).toBeNull();
  });
});

describe("a picture shown large", () => {
  it("is put away and shown on the show when the presenter's view asks, and the show says so", async () => {
    const { watchZoom, zoomShow } = await import("./mirror.ts");
    document.body.innerHTML = '<div class="ks-show"><div class="reveal"><div class="slides"><section class="present"><div class="ks-show-slide"><div data-el="p1"><img class="ks-image-pic"></div></div></section></div></div><div class="ks-show-chrome"></div></div>';
    const reveal = document.querySelector(".reveal")!;
    const picked = vi.fn();
    document.querySelector("img")!.addEventListener("click", picked);
    zoomShow(reveal, "p1");
    expect(picked).toHaveBeenCalledTimes(1);
    const box = document.createElement("div");
    box.className = "ks-show-lightbox";
    const closed = vi.fn();
    box.addEventListener("click", closed);
    document.querySelector(".ks-show-chrome")!.append(box);
    zoomShow(reveal, null);
    expect(closed).toHaveBeenCalledTimes(1);
    const told = vi.fn();
    const stop = watchZoom(reveal, told);
    document.querySelector(".ks-show-chrome")!.dispatchEvent(new CustomEvent("ks-show-zoom", { detail: "p1", bubbles: true }));
    stop();
    expect(told).toHaveBeenCalledWith("p1");
    expect(readMessage({ type: "zoom", element: "p1" })).toEqual({ type: "zoom", element: "p1" });
    expect(readMessage({ type: "zoom", element: 3 })).toBeNull();
  });

  it("carries the presenter's mouse: a place on the picture here is the same place on the show's large copy", async () => {
    const { pictureHandlers } = await import("./mirror.ts");
    const mirror = { move: vi.fn(), click: vi.fn() };
    const overlay = document.createElement("button");
    const picture = document.createElement("img");
    overlay.append(picture);
    picture.getBoundingClientRect = () => ({ left: 100, top: 100, right: 300, bottom: 200, width: 200, height: 100 }) as DOMRect;
    const handlers = pictureHandlers(mirror, "s1");
    handlers.onPointerMove({ clientX: 150, clientY: 175, currentTarget: overlay });
    expect(mirror.move).toHaveBeenLastCalledWith({ slide: "s1", x: 0.25, y: 0.75 });
    handlers.onPointerMove({ clientX: 20, clientY: 20, currentTarget: overlay });
    expect(mirror.move).toHaveBeenLastCalledWith(null);

    const reveal = show();
    const large = document.createElement("div");
    large.className = "ks-show-lightbox";
    large.innerHTML = '<div class="ks-show-lightbox-box"></div>';
    document.querySelector(".ks-show")!.append(large);
    large.querySelector<HTMLElement>(".ks-show-lightbox-box")!.getBoundingClientRect = box(0, 0, 1000, 500);
    showPointer(reveal, { slide: "s1", x: 0.25, y: 0.75 });
    expect(document.querySelector<HTMLElement>(".ks-show > .ks-show-pointer")?.style.transform).toBe("translate(250px, 375px)");
  });
});
