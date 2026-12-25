// Where a new thing goes on a slide. `placeNew` is the one place that decides
// it, for the Insert menu, a paste, a drop, a table, a chart, a part and an idea
// alike: the empty slot that is picked, else the first empty slot that suits the
// thing, else the free place nearest the title's left edge, at a size that suits
// it. It never goes on somebody's words while there is any room beside them.

import type { Element, Theme } from "@kasten-slides/wasm";

import { type Box, boxOf, layoutOf, placeholderOf } from "../theme/index.ts";
import { kindOfRole } from "./layouts/slots.ts";
import { wordsBox } from "./words-box.ts";

/** How far a new element keeps from what is around it, in slide units. */
export const GAP = 16;
/** How far it keeps from the edge of the slide. */
const MARGIN = { x: 48, y: 40 };
/** The least a new element is shrunk to, as a share of the size it prefers; where that does not fit it goes in the middle of the slide instead. */
const LEAST = 0.25;
/** Less than this share of the size it prefers is too small to be beside the prompts of empty slots. */
const SMALL = 0.5;
/** An element that covers this share of the slide is its background, which a new element goes over. */
const BACKGROUND = 0.75;

const EPSILON = 1e-6;

type Size = { w: number; h: number };

/** How good a free rectangle is: by its area, or by how large it lets a thing of a size be. */
type Score = (box: Box) => number;
const area: Score = (box) => box.w * box.h;

/** Whether a rectangle is better than the best so far: a higher score, or as high and wider (a slide is wider than tall), higher up, then further left. */
function better(a: Box, b: Box | null, score: Score): boolean {
  if (!b) return true;
  const [sa, sb] = [score(a), score(b)];
  if (Math.abs(sa - sb) > EPSILON) return sa > sb;
  if (Math.abs(a.w - b.w) > EPSILON) return a.w > b.w;
  return Math.abs(a.y - b.y) > EPSILON ? a.y < b.y : a.x < b.x - EPSILON;
}

/**
 * The largest rectangle inside `frame` that crosses none of the `obstacles`,
 * or null when there is no room at all. Among rectangles of the same size the
 * widest is taken, then the highest, then the leftmost. `score` says what makes
 * one better than another when it is not its area.
 */
export function largestFree(frame: Box, obstacles: readonly Box[], score: Score = area): Box | null {
  const right = frame.x + frame.w;
  const bottom = frame.y + frame.h;
  const things = obstacles.filter((o) => (o.w > 0 || o.h > 0) && o.x < right && o.x + o.w > frame.x && o.y < bottom && o.y + o.h > frame.y);
  const edges = [frame.x, right, ...things.flatMap((o) => [o.x, o.x + o.w])].filter((x) => x >= frame.x && x <= right);
  const xs = [...new Set(edges)].sort((a, b) => a - b);
  let best: Box | null = null;
  for (let i = 0; i < xs.length - 1; i++) {
    for (let j = i + 1; j < xs.length; j++) {
      const x1 = xs[i] as number;
      const x2 = xs[j] as number;
      // What stands in the strip between the two edges, from top to bottom: the room left between them is a rectangle.
      const strip = things.filter((o) => o.x < x2 && o.x + o.w > x1).sort((a, b) => a.y - b.y);
      let cursor = frame.y;
      const consider = (from: number, to: number): void => {
        if (to - from <= 0) return;
        const found = { x: x1, y: from, w: x2 - x1, h: to - from };
        if (better(found, best, score)) best = found;
      };
      for (const o of strip) {
        consider(cursor, Math.min(o.y, bottom));
        cursor = Math.max(cursor, o.y + o.h);
      }
      consider(cursor, bottom);
    }
  }
  return best;
}

const inflate = (b: Box, by: number): Box => ({ x: b.x - by, y: b.y - by, w: b.w + 2 * by, h: b.h + 2 * by });

const crosses = (a: Box, b: Box): boolean => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** The corners a small element that belongs at the edge of the slide (a step label, a citation) is put in. */
export type Corner = "bottom-left" | "bottom-right";
/** How far a corner element is from the edges: the bottom keeps the room the checker asks for round anything on a slide (24), and the right is further, to leave the slide number its place. */
const CORNER = { left: 64, right: 108, bottom: 24 };

/** Where an element of `size` sits in a corner of the slide, clear of the edge and of the slide number. */
export function cornerBox(size: { w: number; h: number }, corner: Corner, slide: { w: number; h: number }): Box {
  const x = corner === "bottom-right" ? slide.w - CORNER.right - size.w : CORNER.left;
  return { x: Math.round(x), y: Math.round(slide.h - CORNER.bottom - size.h), w: size.w, h: size.h };
}

/**
 * The corner itself or, when something small stands at the foot of the slide there (its number, the name of the talk),
 * the place beside or over that; undefined when neither is free.
 */
function inCorner(size: { w: number; h: number }, obstacles: readonly Box[], slide: { w: number; h: number }, corner: Corner): Box | undefined {
  const inTheWay = (box: Box): Box | undefined => obstacles.find((o) => crosses(inflate(o, 4), box));
  const there = cornerBox(size, corner, slide);
  const taken = inTheWay(there);
  if (!taken) return there;
  if (taken.y < slide.h * 0.8) return undefined;
  const beside = { ...there, x: Math.round(corner === "bottom-right" ? taken.x - GAP / 2 - size.w : taken.x + taken.w + GAP / 2) };
  const over = { ...there, y: Math.round(taken.y - GAP / 2 - size.h) };
  const near = corner === "bottom-right" ? [beside, over] : [over, beside];
  return near.find((box) => box.x >= 0 && box.x + box.w <= slide.w && box.y >= 0 && !inTheWay(box));
}

/** How far each element put over the others is moved from the one before it, so that it does not hide exactly behind it. */
const CASCADE = 24;

/**
 * The box for an element that prefers `size`, on a slide of `slide` units with
 * `obstacles` on it: in the middle of the largest free place (shrunk, with its
 * shape kept, if the place is small); over the middle of the slide when there is
 * hardly any room. With the title's box as `title` it is in line with the title:
 * at its left edge, at the top of the free place. Whole numbers.
 */
export function boxFor(size: { w: number; h: number }, obstacles: readonly Box[], slide: { w: number; h: number }, corner?: Corner, title?: Box | null): Box {
  return freeBoxFor(size, obstacles, slide, corner, title) ?? middleBox(size, obstacles, slide);
}

/** The part of the slide a new thing goes on: inside the margins, or as wide as the title. */
function frameOf(slide: Size, title?: Box | null): Box {
  const side = title ? Math.max(0, Math.min(title.x, slide.w / 2)) : MARGIN.x;
  return { x: side, y: MARGIN.y, w: slide.w - 2 * side, h: slide.h - 2 * MARGIN.y };
}

/** The left edge of a place: exactly the frame's where it begins there, since a design's title need not stand on a whole number, else a whole number. */
const inLine = (x: number, frame: Box): number => (x === frame.x ? x : Math.round(x));

/** `boxFor` where there is room for it; null where there is not. */
function freeBoxFor(size: { w: number; h: number }, obstacles: readonly Box[], slide: { w: number; h: number }, corner?: Corner, title?: Box | null): Box | null {
  if (corner) {
    const there = inCorner(size, obstacles, slide, corner);
    if (there) return there;
  }
  const frame = frameOf(slide, title);
  const around = obstacles.map((o) => inflate(o, GAP));
  const fits = (room: Box): number => Math.min(1, room.w / size.w, room.h / size.h);
  // In line with a title, the place that lets the thing be largest is the best; without one, the largest place.
  const free = largestFree(frame, around, title ? fits : area);
  if (!free || fits(free) < LEAST) return null;
  const w = Math.max(1, Math.round(size.w * fits(free)));
  const h = Math.max(1, Math.round(size.h * fits(free)));
  if (title) return { x: inLine(free.x, frame), y: Math.round(free.y), w, h };
  return { x: Math.round(free.x + (free.w - w) / 2), y: Math.round(free.y + (free.h - h) / 2), w, h };
}

/**
 * The free place for a thing that takes the width there is and keeps its height (a table): never smaller than `least`, so its words can
 * still be read. Null where there is no such place.
 */
function wideBoxFor(size: Size, least: Size, obstacles: readonly Box[], slide: Size, title: Box | null): Box | null {
  const low = { w: Math.min(size.w, least.w), h: Math.min(size.h, least.h) };
  const frame = frameOf(slide, title);
  const free = largestFree(frame, obstacles.map((o) => inflate(o, GAP)), (room) => (room.w < low.w || room.h < low.h ? 0 : Math.min(1, room.w / size.w) * Math.min(1, room.h / size.h)));
  if (!free || free.w < low.w || free.h < low.h) return null;
  const w = Math.round(Math.min(size.w, free.w));
  const h = Math.round(Math.min(size.h, free.h));
  if (title) return { x: inLine(free.x, frame), y: Math.round(free.y), w, h };
  return { x: Math.round(free.x + (free.w - w) / 2), y: Math.round(free.y + (free.h - h) / 2), w, h };
}

/** The largest free place for something that takes what room there is (words, a table), in line with the title; null when none is as large as `least`. */
export function freePlace(on: PlaceOn, least: { w: number; h: number }): Box | null {
  const title = titleBox(on);
  return wideBoxFor(on.size, least, inTheWay(on, true), on.size, title) ?? wideBoxFor(on.size, least, inTheWay(on, false), on.size, title);
}

/** Over the middle of the slide: not exactly over something that starts in the same place, or it would be hidden behind it. */
function middleBox(size: { w: number; h: number }, obstacles: readonly Box[], slide: { w: number; h: number }): Box {
  const scale = Math.min(1, slide.w / size.w, slide.h / size.h);
  const w = Math.max(1, Math.round(size.w * scale));
  const h = Math.max(1, Math.round(size.h * scale));
  let x = Math.round((slide.w - w) / 2);
  let y = Math.round((slide.h - h) / 2);
  for (let step = 0; step < 8 && obstacles.some((o) => Math.abs(o.x - x) < 6 && Math.abs(o.y - y) < 6) && x + CASCADE + w <= slide.w && y + CASCADE + h <= slide.h; step++) {
    x += CASCADE;
    y += CASCADE;
  }
  return { x, y, w, h };
}

/** Whether an element has nothing to show when presented: an empty prompt of the layout. */
export function isEmptyPrompt(element: Element): boolean {
  if (element.placeholder == null) return false;
  if (element.type === "text") return element.text.paragraphs.every((paragraph) => paragraph.runs.every((run) => run.t === "" && !run.field));
  return element.type === "image" && element.src === "";
}

/**
 * Whether an element is what the slot of a layout for a table or a chart starts with, as the engine makes it: a table with nothing in it,
 * or the chart of four sample columns. It holds the place for the real one, which goes in its stead.
 */
export function isStarter(element: Element): boolean {
  if (element.type === "table" && element.placeholder === "table") {
    return element.rows.every((row) => row.cells.every((cell) => cell.text.paragraphs.every((paragraph) => paragraph.runs.every((run) => run.t === "" && !run.field))));
  }
  if (element.type !== "chart" || element.placeholder !== "chart" || element.x != null) return false;
  const [series] = element.series;
  return element.title == null && element.series.length === 1 && series?.name === "Sample" && series.values.join() === "4,7,5,9" && element.categories.join() === "First,Second,Third,Fourth";
}

function unionOf(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

function boxIn(theme: Theme, layout: string, element: Element): Box | null {
  const own = boxOf(theme, layout, element);
  if (own) return own;
  return element.type === "group" ? unionOf(element.children.flatMap((child) => boxIn(theme, layout, child) ?? [])) : null;
}

/**
 * The places on a slide that a new element keeps out of: every element that
 * shows something. Empty prompts are not among them, and neither is a
 * background (an element over most of the slide).
 */
export function occupiedBy(theme: Theme, layout: string, elements: readonly Element[], slide: { w: number; h: number }): Box[] {
  return elements.flatMap((element) => {
    if (isEmptyPrompt(element) || isStarter(element)) return [];
    const box = boxIn(theme, layout, element);
    return box && box.w * box.h < BACKGROUND * slide.w * slide.h ? [box] : [];
  });
}

/** What the theme draws on every slide of this layout (a header bar, a logo), which is as much in the way as anything on the slide. */
export function masterBoxes(theme: Theme, layout: string, slide: { w: number; h: number }): Box[] {
  if (layoutOf(theme, layout)?.hideMaster) return [];
  return occupiedBy(theme, layout, theme.master ?? [], slide);
}

/** A slide as far as placing something on it goes. */
export interface PlaceOn {
  theme: Theme;
  layout: string;
  elements: readonly Element[];
  size: { w: number; h: number };
  /** What is selected: an empty slot among it is filled before any other. */
  selection?: readonly string[];
}

/** How a new thing is placed. */
export interface PlaceHow {
  /**
   * Which empty slots it goes in without being asked: `picture` and `block` the first one for a picture, then one for text; `code` first one
   * for code; `none` (the default) only a slot that is picked, and never the title.
   */
  slots?: "picture" | "block" | "code" | "none";
  /**
   * What it does with a slot: `fill` takes all of it, `wide` its width, and `contain` (the default) keeps its own shape inside it. In the
   * free place a `wide` thing takes the width there is and keeps its height; the others keep their shape.
   */
  fit?: "fill" | "wide" | "contain";
  /** The least a `wide` thing can be with its words still readable. */
  least?: Size | undefined;
  /** A small thing for the edge of the slide: that corner when it is free, and never a slot. */
  corner?: Corner | undefined;
}

export interface Placed {
  box: Box;
  /** The empty slot it takes the place of. */
  slot?: { id: string; role: string };
}

/** The part of the slide a slot stands for: `data` (a table or a chart), `picture`, `text`, `code`, or null for the title and the small lines, which take words only. */
function slotFor(on: PlaceOn, element: Element): "data" | "picture" | "text" | "code" | null {
  if (isStarter(element) && !element.locked) return "data";
  if (!isEmptyPrompt(element) || element.locked) return null;
  if (element.type === "image") return "picture";
  if (placeholderOf(on.theme, on.layout, element)?.style === "code") return "code";
  const kind = kindOfRole(element.placeholder ?? "");
  return kind === "body" || (kind === "text" && /^text\d*$/.test(element.placeholder ?? "")) ? "text" : null;
}

/** The empty slot for words, pictures or code at a point of the slide, when nothing lies over it there. */
export function slotAt(on: PlaceOn, at: { x: number; y: number }): Element | undefined {
  const top = on.elements.findLast((element) => {
    const box = boxIn(on.theme, on.layout, element);
    return box !== null && at.x >= box.x && at.x <= box.x + box.w && at.y >= box.y && at.y <= box.y + box.h;
  });
  return top && slotFor(on, top) !== null ? top : undefined;
}

/** The empty slots whose prompt would show behind or through something put at `box`. The title is not one: its place stays. */
export function promptsUnder(on: PlaceOn, box: Box): Element[] {
  return on.elements.filter((element) => {
    const own = slotFor(on, element) === null ? null : boxOf(on.theme, on.layout, element);
    return own !== null && crosses(promptBox(on, element, own), box);
  });
}

/** Where the prompt of an empty slot is drawn: all of a place for a picture, the words of a place for words. */
function promptBox(on: PlaceOn, element: Element, box: Box): Box {
  const slot = placeholderOf(on.theme, on.layout, element);
  return element.type === "image" ? box : wordsBox(on.theme, box, { paragraphs: [{ runs: [{ t: slot?.prompt ?? "" }] }] }, slot ?? {});
}

const ORDER = { picture: ["picture", "text", "data"], block: ["data", "picture", "text", "code"], code: ["code", "text", "picture"], none: [] } as const;

/** The empty slot a new thing takes: the one picked, else the first that suits it. */
export function slotToFill(on: PlaceOn, slots: NonNullable<PlaceHow["slots"]>): Element | undefined {
  const picked = on.elements.find((element) => on.selection?.length === 1 && on.selection[0] === element.id && slotFor(on, element) !== null);
  if (picked) return picked;
  for (const kind of ORDER[slots]) {
    const found = on.elements.find((element) => slotFor(on, element) === kind);
    if (found) return found;
  }
  return undefined;
}

/** What a new thing keeps off: everything shown, all of the title (nothing stands beside a title), the words of any other slot rather than all of the slot, and the prompts of empty slots. */
function inTheWay(on: PlaceOn, prompts: boolean): Box[] {
  const shown = on.elements.flatMap((element) => {
    const box = boxIn(on.theme, on.layout, element);
    const slot = placeholderOf(on.theme, on.layout, element);
    if (!box) return [];
    if (element.placeholder === "title") return [box];
    if (isEmptyPrompt(element) || isStarter(element)) {
      if (!prompts) return [];
      return [promptBox(on, element, box)];
    }
    if (element.type === "text" && slot && !element.style) return [wordsBox(on.theme, box, element.text, slot)];
    return box.w * box.h < BACKGROUND * on.size.w * on.size.h ? [box] : [];
  });
  return [...shown, ...masterBoxes(on.theme, on.layout, on.size)];
}

/** The title's box, which what is added is in line with; none on a slide without a title, where it goes in the middle. */
function titleBox(on: PlaceOn): Box | null {
  const title = on.elements.find((element) => element.placeholder === "title");
  return title ? boxOf(on.theme, on.layout, title) : null;
}

/** A box of the shape of `size` inside `room`: at its top left, or in its middle when it is a place for a picture. */
export function containIn(room: Box, size: { w: number; h: number }, middle: boolean): Box {
  const scale = Math.min(1, room.w / size.w, room.h / size.h);
  const w = Math.max(1, Math.round(size.w * scale));
  const h = Math.max(1, Math.round(size.h * scale));
  return middle ? { x: Math.round(room.x + (room.w - w) / 2), y: Math.round(room.y + (room.h - h) / 2), w, h } : { x: room.x, y: room.y, w, h };
}

/** Where a new thing that prefers `size` goes on the slide, and the empty slot it takes the place of, if it takes one. */
export function placeNew(on: PlaceOn, size: { w: number; h: number }, how: PlaceHow = {}): Placed {
  const slot = how.corner ? undefined : slotToFill(on, how.slots ?? "none");
  const all = slot ? boxOf(on.theme, on.layout, slot) : null;
  if (slot && all) {
    // A place for a picture may run to the edge of the slide; words and numbers there would touch it.
    const room = slot.type === "image" && how.slots !== "picture" ? inside(all, on.size) : all;
    const box = how.fit === "fill" ? room : how.fit === "wide" ? { ...room, h: Math.max(Math.min(size.h, room.h), Math.min(how.least?.h ?? 0, on.size.h - room.y)) } : containIn(room, size, slot.type === "image");
    return { box, slot: { id: slot.id, role: slot.placeholder ?? "" } };
  }
  const title = titleBox(on);
  const taken = inTheWay(on, true);
  if (how.fit === "wide") {
    const least = how.least ?? { w: 0, h: 0 };
    const shown = inTheWay(on, false);
    return { box: wideBoxFor(size, least, taken, on.size, title) ?? wideBoxFor(size, least, shown, on.size, title) ?? middleBox(size, shown, on.size) };
  }
  const beside = freeBoxFor(size, taken, on.size, how.corner, title);
  if (beside && beside.w >= size.w * SMALL) return { box: beside };
  // Beside the prompts of the layout it would be tiny: they are not on the slide when it is shown, so it may go over them.
  const over = freeBoxFor(size, inTheWay(on, false), on.size, how.corner, title);
  if (over && over.w > (beside?.w ?? 0)) return { box: over };
  return { box: beside ?? middleBox(size, inTheWay(on, false), on.size) };
}

/** The part of a slot that is inside the margins of the slide. */
function inside(box: Box, slide: Size): Box {
  const x = Math.max(box.x, box.x <= 0 ? MARGIN.x : 0);
  const y = Math.max(box.y, box.y <= 0 ? MARGIN.y : 0);
  const right = box.x + box.w >= slide.w ? slide.w - MARGIN.x : box.x + box.w;
  const bottom = box.y + box.h >= slide.h ? slide.h - MARGIN.y : box.y + box.h;
  return { x, y, w: right - x, h: bottom - y };
}
