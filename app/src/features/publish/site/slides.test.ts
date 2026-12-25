// The words that go out with a slide's picture are the ones that can be seen on it.

import type { Element, Slide } from "@kasten-slides/wasm";
import { expect, it } from "vitest";

import { wordsOn } from "./slides";

const text = (words: string, over: object = {}) => ({ type: "text", id: words, x: 10, y: 10, w: 100, h: 40, text: { paragraphs: words.split("\n").map((t) => ({ runs: [{ t }] })) }, ...over }) as unknown as Element;

it("tells what can be seen, in the order it is read, and nothing else", () => {
  const slide = {
    id: "s",
    layout: "blank",
    steps: 2,
    notes: "Do not say this",
    comments: [{ text: "Nor this" }],
    elements: [
      text("Below", { y: 300 }),
      text("Title\nin two", { y: 200, placeholder: "title", name: "A layer's name" }),
      text("Beside the slide", { x: 1200 }),
      text("Gone at the end", { stepStates: { 1: "normal", 2: "hidden" } }),
      text("Comes", { y: 310, stepStates: { 0: "hidden", 1: "normal" } }),
      { type: "group", id: "g", x: 0, y: 400, w: 10, h: 10, children: [text("In a group"), text("Hidden there", { stepStates: { 0: "hidden" } })] },
      { type: "image", id: "i", src: "assets/secret-name.png", x: 0, y: 450, w: 10, h: 10, alt: "A boat" },
      { type: "image", id: "j", src: "assets/secret-name.png", x: 0, y: 460, w: 10, h: 10 },
    ],
  } as unknown as Slide;
  expect(wordsOn(slide, { w: 960, h: 540 })).toEqual(["Title", "in two", "Below", "Comes", "In a group", "A boat"]);
});
