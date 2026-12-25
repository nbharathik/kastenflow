// A deck's slides as pictures with their words. This carries the slide
// renderer, so it is loaded for a deck only. What is hidden, the speaker
// notes and the comments are never drawn and never read.

import { DeckEngine, loadSlides, type Element, type Slide } from "@kasten-slides/wasm";
import { slidePictures, slideTitle } from "@kasten-slides/react/render-host";

export interface DrawnSlide {
  /** Its place among the slides that are shown, from 1. */
  number: number;
  png: Uint8Array;
  title: string;
  /** The words on it, a paragraph each. */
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
      return slide ? [{ number, png: bytes, title: slide.access?.title || slideTitle(slide), text: wordsOn(slide, deck.size) }] : [];
    });
  } finally {
    engine.dispose();
  }
}

/** The words of a slide in the order they are read; what lies beside the slide is not seen, so it is not told. */
export function wordsOn(slide: Slide, size: { w: number; h: number }): string[] {
  const steps = slide.steps ?? 0;
  const order = new Map((slide.access?.readingOrder ?? []).map((id, i) => [id, i]));
  const at = (e: Element) => order.get(e.id) ?? order.size;
  const top = (e: Element) => ("y" in e ? (e.y ?? 0) : 0);
  const isTitle = (e: Element) => (e.placeholder === "title" ? 0 : 1);
  return slide.elements
    .filter((e) => seen(e, size) && stays(e, steps))
    .sort((a, b) => at(a) - at(b) || isTitle(a) - isTitle(b) || top(a) - top(b))
    .flatMap((e) => wordsOf(e, steps));
}

/** Whether an element is there when the slide ends, which is how it is drawn: what was hidden at its last change is not. */
function stays(element: Element, steps: number): boolean {
  const last = Object.entries(element.stepStates ?? {})
    .filter(([step]) => Number(step) <= steps)
    .sort(([a], [b]) => Number(a) - Number(b))
    .pop();
  return last?.[1] !== "hidden";
}

/** Without a place of its own an element stands where its layout says. */
function seen({ x, y, w, h }: Element, size: { w: number; h: number }): boolean {
  if (typeof x !== "number" || typeof y !== "number") return true;
  return x < size.w && y < size.h && x + (w ?? 0) >= 0 && y + (h ?? 0) >= 0;
}

/** What a part of an element holds that is not drawn as words. */
const SILENT = new Set(["style", "stepStates", "stepFx", "source", "name", "link", "alt"]);

function wordsOf(element: Element, steps: number): string[] {
  if (element.type === "code") return element.code.split("\n").filter((line) => line.trim());
  if (element.type === "group") return element.children.filter((e) => stays(e, steps)).flatMap((e) => wordsOf(e, steps));
  const lines = paragraphs(element);
  return lines.length > 0 ? lines : element.alt?.trim() ? [element.alt.trim()] : [];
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
