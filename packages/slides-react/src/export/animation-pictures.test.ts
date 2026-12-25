// @vitest-environment node
import type { Element, Slide } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import type { Picture } from "../animation/use.ts";
import { stateAt } from "../render/steps.ts";
import { type Drawn, slideOfPictures } from "./animation-pictures.ts";

const FILE = "assets/story.animation.svg";
const animation = (more: object = {}): Picture => ({ type: "image", id: "e-a", x: 0, y: 0, w: 480, h: 270, src: FILE, ...more }) as Picture;
const words = (more: object = {}): Element => ({ type: "text", id: "e-t", x: 0, y: 0, w: 100, h: 20, text: { paragraphs: [] }, ...more }) as unknown as Element;
const slideOf = (steps: number, ...elements: Element[]): Slide => ({ id: "s-1", layout: "blank", steps, elements }) as Slide;
const drawn: Drawn = { still: "still", steps: ["one", "two", "three"], waits: "waits" };
const made = (slide: Slide, pictures: Drawn = drawn): Slide => slideOfPictures(slide, new Map([["e-a", pictures]]));

/** What can be seen at each step of the slide: the pictures by name, with the state when it is not the usual one. */
function seen(slide: Slide): string[] {
  const pictures = slide.elements.filter((element): element is Picture => element.type === "image");
  return Array.from({ length: (slide.steps ?? 0) + 1 }, (_, step) =>
    pictures
      .map((picture) => ({ src: "film" in picture ? "film" : picture.src, state: stateAt(picture, step) }))
      .filter(({ state }) => state !== "hidden")
      .map(({ src, state }) => (state === "normal" ? src : `${src} ${state}`))
      .join("+"),
  );
}

describe("the pictures of an animation's steps", () => {
  it("each stand at their own step of the slide", () => {
    const slide = made(slideOf(2, animation({ animation: { steps: [0, 1, 2] } })));
    expect(seen(slide)).toEqual(["one", "two", "three"]);
    expect(new Set(slide.elements.map((element) => element.id)).size).toBe(3);
    expect(slide.elements[0]?.id).toBe("e-a");
  });

  it("begin with how it stands before its click, and stay at the last", () => {
    const slide = slideOf(4, animation({ animation: { start: "click", steps: [0, 2] } }), words({ stepStates: { 0: "hidden", 4: "normal" } }));
    expect(seen(made(slide))).toEqual(["waits", "one", "three", "three"]);
  });

  it("are hidden and dimmed when the animation is", () => {
    const states = { 0: "hidden", 1: "normal", 3: "dimmed" };
    expect(seen(made(slideOf(3, animation({ stepStates: states, animation: { steps: [0, 1, 2] } }))))).toEqual(["", "one", "two", "three dimmed"]);
  });

  it("are the still for one that plays through, or never starts", () => {
    expect(seen(made(slideOf(0, animation())))).toEqual(["still"]);
    expect(seen(made(slideOf(0, animation({ animation: { start: "never", steps: [0, 1] } }))))).toEqual(["still"]);
  });

  it("are found in a group", () => {
    const group = { type: "group", id: "e-g", children: [animation({ animation: { steps: [0, 1] } })] } as unknown as Element;
    const [out] = made(slideOf(1, group)).elements;
    expect(out?.type === "group" && out.children.map((child) => (child as Picture).src)).toEqual(["one", "two"]);
  });
});

describe("an animation as one picture", () => {
  const still: Drawn = { still: "still", alt: "A story" };

  it("leaves out the steps that were only its own, and moves the others up", () => {
    const slide = made(slideOf(4, animation({ animation: { steps: [0, 1, 2] } }), words({ stepStates: { 0: "hidden", 3: "normal", 4: "dimmed" }, stepFx: { 3: { kind: "fade" } } })), still);
    expect(slide.steps).toBe(2);
    expect(slide.elements[1]?.stepStates).toEqual({ 0: "hidden", 1: "normal", 2: "dimmed" });
    expect(slide.elements[1]?.stepFx).toEqual({ 1: { kind: "fade" } });
  });

  it("keeps the steps of a code block's lines", () => {
    const code = { type: "code", id: "e-c", focus: ["1", "2"] } as unknown as Element;
    expect(made(slideOf(3, animation({ animation: { steps: [0, 1, 2, 3] } }), code), still).steps).toBe(2);
  });

  it("names the file it came from, says what it shows, and keeps what it says itself", () => {
    const how = { steps: [0, 1] };
    const [picture] = made(slideOf(1, animation({ animation: how })), still).elements;
    expect(picture).toMatchObject({ src: "still", animationFile: FILE, animation: how, alt: "A story" });
    expect(made(slideOf(0, animation({ alt: "Mine" })), still).elements[0]).toMatchObject({ alt: "Mine" });
  });

  it("leaves a slide without one, and one that could not be read, as they are", () => {
    const plain = slideOf(2, words());
    expect(made(plain)).toBe(plain);
    const lost = slideOf(1, animation({ animation: { steps: [0, 1] } }));
    expect(slideOfPictures(lost, new Map())).toBe(lost);
  });
});

describe("an animation as a film", () => {
  const film: Drawn = { still: "still", film: { src: "a.mp4", seconds: 4, loop: true, kind: "mp4" } };
  const filmOf = (slide: Slide): unknown => slide.elements.map((element) => (element as { film?: unknown }).film).find(Boolean);

  it("starts with the slide or with a click, over its poster", () => {
    const auto = made(slideOf(2, animation({ animation: { steps: [0, 1, 2] } })), film);
    expect(auto.steps).toBe(0);
    expect(auto.elements[0]).toMatchObject({ src: "still", film: { src: "a.mp4", seconds: 4, loop: true, click: false } });
    expect(filmOf(made(slideOf(1, animation({ animation: { start: "click" } })), film))).toMatchObject({ click: true });
    expect(filmOf(made(slideOf(0, animation({ animation: { start: "never" } })), film))).toMatchObject({ click: true });
  });

  it("plays on the one page where it begins, and is its picture on the others", () => {
    const slide = made(slideOf(2, animation({ animation: { start: "click" } }), words({ stepStates: { 0: "hidden", 1: "normal", 2: "dimmed" } })), film);
    expect(seen(slide)).toEqual(["still", "film", "still"]);
    expect(filmOf(slide)).toMatchObject({ click: false });
  });

  it("is a picture that moves when it is a GIF", () => {
    const [gif] = made(slideOf(0, animation()), { still: "still", film: { src: "a.gif", seconds: 4, loop: false, kind: "gif" } }).elements;
    expect(gif).toMatchObject({ src: "a.gif" });
    expect(gif).not.toHaveProperty("film");
  });
});
