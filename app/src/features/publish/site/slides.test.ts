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

const rect = (over: object = {}) => ({ type: "shape", id: "r", shape: "rect", x: 0, y: 0, w: 300, h: 300, style: { fill: { color: "#ffffff" } }, ...over });
const told = (...elements: object[]) => wordsOn({ id: "s", layout: "blank", elements } as unknown as Slide, { w: 960, h: 540 });

it("says nothing of what is clear or wholly under something solid", () => {
  expect(told(text("Clear", { style: { opacity: 0 } }), { type: "group", id: "g", style: { opacity: 0 }, children: [text("Clear group")] })).toEqual([]);
  expect(told(text("Under"), rect())).toEqual([]);
  expect(told(text("Under a group's"), { type: "group", id: "g", children: [rect()] })).toEqual([]);
  expect(told(text("Under, turned", { rotation: 90, y: 100 }), rect({ style: { fill: { color: "#fff" }, radius: 10 } }))).toEqual([]);
  expect(told(text("Under words"), text("On top", { x: 0, y: 0, w: 400, h: 400, style: { fill: { color: "accent1" } } }))).toEqual(["On top"]);
});

it("still tells what can be seen beside, through or before a shape", () => {
  const seen: [string, object][] = [
    ["over it", rect({ w: 60 })],
    ["round", rect({ shape: "ellipse" })],
    ["turned", rect({ rotation: 45 })],
    ["no fill", rect({ style: {} })],
    ["glass", rect({ style: { fill: { color: "#fff", alpha: 0.5 } } })],
    ["faded", rect({ style: { fill: { color: "#fff" }, opacity: 0.4 } })],
    ["gone at the end", rect({ stepStates: { 0: "hidden" } })],
    ["an empty slot", rect({ placeholder: "body" })],
    ["a corner", rect({ x: 8, y: 8, style: { fill: { color: "#fff" }, radius: 60 } })],
  ];
  for (const [why, shape] of seen) expect(told(text(why), shape), why).toEqual([why]);
  expect(told(rect(), text("In front"))).toEqual(["In front"]);
});

it("never tells what a picture's file was called", () => {
  const image = (alt: string, src = "assets/my-secret-name-2.png") => ({ type: "image", id: alt, src, x: 0, y: 0, w: 9, h: 9, alt });
  expect(told(image("My Secret Name"), image("Screenshot 2026-12-01 at 10.33.22.png", "assets/pasted.png"), image("C:\\Users\\sam\\old boat.JPG", "assets/image1.jpg"))).toEqual([]);
  expect(told(image("Diagram: Secret merger"), image("A boat at sea"))).toEqual(["Diagram", "A boat at sea"]);
});
