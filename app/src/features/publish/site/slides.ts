// A deck's slides as pictures with their words. This carries the slide
// renderer, so it is loaded for a deck only. What is hidden, the speaker
// notes and the comments are never drawn and never read.

import { DeckEngine, loadSlides, type Element, type Slide } from "@kasten-slides/wasm";
import { slidePictures } from "@kasten-slides/react/render-host";

import { described } from "./described";

export interface DrawnSlide {
  /** Its place among the slides that are shown, from 1. */
  number: number;
  png: Uint8Array;
  /** What its author calls it for people who cannot see it. */
  title: string;
  /** The words that can be seen on it, a paragraph each. */
  text: string[];
}

/** 1920 pixels for a slide of 960 units. */
const SCALE = 2;

export async function drawSlides(file: Uint8Array, readAsset: (path: string) => Promise<Uint8Array>): Promise<DrawnSlide[]> {
  await loadSlides();
  const engine = DeckEngine.open(new TextDecoder().decode(file));
  try {
    const { deck } = engine;
    const shown = deck.slides.filter((slide) => !slide.hidden);
    const { pictures } = await slidePictures(
      deck,
      { scope: "all", scale: SCALE, steps: "final" },
      { read: (path) => readAsset(path).catch(() => undefined), missing: (page) => `Slide ${page.number} could not be drawn, so the deck is not ready to publish.` },
    );
    return pictures.flatMap(({ number, bytes }) => {
      const slide = shown[number - 1];
      return slide ? [{ number, png: bytes, title: slide.access?.title?.trim() ?? "", text: wordsOn(slide, deck.size) }] : [];
    });
  } finally {
    engine.dispose();
  }
}

/** The words of a slide in the order they are read; what nobody sees on its picture is not told. */
export function wordsOn(slide: Slide, size: Size): string[] {
  const visible = visibleOn(slide, size);
  const order = new Map((slide.access?.readingOrder ?? []).map((id, i) => [id, i]));
  const at = (e: Element) => order.get(e.id) ?? order.size;
  const top = (e: Element) => ("y" in e ? (e.y ?? 0) : 0);
  const isTitle = (e: Element) => (e.placeholder === "title" ? 0 : 1);
  return [...slide.elements].sort((a, b) => at(a) - at(b) || isTitle(a) - isTitle(b) || top(a) - top(b)).flatMap((e) => wordsOf(e, visible));
}

type Size = { w: number; h: number };
type Box = { x: number; y: number; w: number; h: number };
/** An element that is no group, as strong as it and the groups around it are drawn. */
type Layer = { element: Element; opacity: number };

/** How a step leaves an element when the slide ends, which is how it is drawn. */
function lastState(element: Element, steps: number): string {
  const last = Object.entries(element.stepStates ?? {})
    .filter(([step]) => Number(step) <= steps)
    .sort(([a], [b]) => Number(a) - Number(b))
    .pop();
  return last?.[1] ?? "normal";
}

/** What is drawn, from the back to the front. */
function layers(elements: readonly Element[], steps: number, around = 1): Layer[] {
  return elements.flatMap((element) => {
    const state = lastState(element, steps);
    const opacity = state === "hidden" ? 0 : around * (element.style?.opacity ?? 1) * (state === "dimmed" ? 0.5 : 1);
    return element.type === "group" ? layers(element.children, steps, opacity) : [{ element, opacity }];
  });
}

/** The elements of which something can be seen: not clear, on the slide, and not wholly under something that lets nothing through. */
function visibleOn(slide: Slide, size: Size): Set<Element> {
  const drawn = layers(slide.elements, slide.steps ?? 0);
  const covers = drawn.map(coverOf);
  return new Set(
    drawn
      .filter(({ element, opacity }, i) => {
        if (opacity < 0.01) return false;
        const box = boxOf(element);
        if (!box) return true;
        const on = box.x < size.w && box.y < size.h && box.x + box.w >= 0 && box.y + box.h >= 0;
        return on && !covers.some((cover, at) => at > i && cover && holds(cover, box));
      })
      .map(({ element }) => element),
  );
}

const holds = (a: Box, b: Box) => a.x <= b.x && a.y <= b.y && a.x + a.w >= b.x + b.w && a.y + a.h >= b.y + b.h;

/** Where an element stands, turned as it is. Without a place of its own it stands where its layout says, which is not known here. */
function boxOf({ x, y, w, h, rotation }: Element): Box | null {
  if (typeof x !== "number" || typeof y !== "number") return null;
  const [wide, high] = [w ?? 0, h ?? 0];
  const turn = ((rotation ?? 0) * Math.PI) / 180;
  if (turn === 0) return { x, y, w: wide, h: high };
  const [sin, cos] = [Math.abs(Math.sin(turn)), Math.abs(Math.cos(turn))];
  const [across, down] = [wide * cos + high * sin, wide * sin + high * cos];
  return { x: x + (wide - across) / 2, y: y + (high - down) / 2, w: across, h: down };
}

/** The part of the slide of which an element hides all that is under it: a filled box that is solid and stands straight. */
function coverOf({ element, opacity }: Layer): Box | null {
  const box = boxOf(element);
  const style = element.style;
  const solid = (alpha: number | null | undefined) => (alpha ?? 1) > 0.99;
  const isBox = element.type === "text" || (element.type === "shape" && (element.shape === "rect" || element.shape === "roundRect"));
  if (!box || !isBox || !solid(opacity) || (element.rotation ?? 0) % 360 !== 0 || !style?.fill || !solid(style.fill.alpha)) return null;
  if (style.gradient && !style.gradient.stops.every((stop) => solid(stop.alpha))) return null;
  // An empty slot is not drawn.
  if (element.placeholder && paragraphs(element).length === 0) return null;
  const radius = style.radius ?? (element.type === "shape" && element.shape === "roundRect" ? Math.min(box.w, box.h) / 6 : 0);
  const corner = Math.min(radius, box.w / 2, box.h / 2) * 0.3;
  return { x: box.x + corner, y: box.y + corner, w: box.w - 2 * corner, h: box.h - 2 * corner };
}

/** What a part of an element holds that is not drawn as words. */
const SILENT = new Set(["style", "stepStates", "stepFx", "source", "name", "link", "alt"]);

/** The description the editor gives the picture of a diagram, with the diagram's name. */
const OF_DIAGRAM = /^Diagram: /;

function wordsOf(element: Element, visible: ReadonlySet<Element>): string[] {
  if (element.type === "group") return element.children.flatMap((e) => wordsOf(e, visible));
  if (!visible.has(element)) return [];
  if (element.type === "code") return element.code.split("\n").filter((line) => line.trim());
  const lines = paragraphs(element);
  if (lines.length > 0) return lines;
  const alt = described(element.alt ?? "", "src" in element && typeof element.src === "string" ? element.src : "");
  return alt ? [OF_DIAGRAM.test(alt) ? "Diagram" : alt] : [];
}

function paragraphs(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(paragraphs);
  if (value === null || typeof value !== "object") return [];
  const found = value as { paragraphs?: { runs?: { t?: unknown }[] }[] };
  if (Array.isArray(found.paragraphs)) {
    return found.paragraphs.map((p) => (p.runs ?? []).map((run) => (typeof run.t === "string" ? run.t : "")).join("").trim()).filter(Boolean);
  }
  return Object.entries(value).flatMap(([key, inner]) => (SILENT.has(key) ? [] : paragraphs(inner)));
}
