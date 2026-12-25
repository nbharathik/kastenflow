// Putting pictures on the shown slide, however they came: chosen, pasted, dropped or picked in the drawer. Each empty picture slot takes one,
// cropped to fill it; the rest go side by side in an empty slot for text or in the free place, at their own shape. Pictures let go or pasted
// at the pointer stay there, unless the pointer is over an empty slot, which takes them. The whole is one step of undo.

import type { AnimationUse, Element } from "@kasten-slides/wasm";

import { hitAt, itemsOf } from "../canvas/geometry.ts";
import { image as imageElement } from "../factory.ts";
import { shownSlide } from "../insert-composite.ts";
import { GAP, type PlaceOn, containIn, placeNew, slotToFill } from "../placement.ts";
import type { EditorSession } from "../session/session.ts";
import type { Box } from "../session/types.ts";
import { coverCrop, preferredBox } from "./crop.ts";

export interface Picture {
  path: string;
  /** How many pixels wide and high it is. */
  size: { w: number; h: number };
  alt: string;
  /** How it behaves here, for a living animation: it is never cropped, so that nothing in it that can be touched is cut off. */
  animation?: Partial<AnimationUse>;
}

const behaviour = ({ animation }: Picture): { animation?: Partial<AnimationUse> } => (animation && Object.keys(animation).length > 0 ? { animation } : {});

type Size = { w: number; h: number };
type Operations = Parameters<EditorSession["core"]["applyBatch"]>[0];

/** Pictures set in `rows` rows, each row one height, at sizes near those they prefer: the size of the whole, and where each is in it. */
function arranged(sizes: readonly Size[], rows: number): { size: Size; boxes: Box[] } {
  const height = Math.max(...sizes.map((size) => size.h));
  const perRow = Math.ceil(sizes.length / rows);
  const boxes: Box[] = [];
  let width = 0;
  sizes.forEach((size, i) => {
    const row = Math.floor(i / perRow);
    const before = i % perRow === 0 ? undefined : boxes[i - 1];
    const x = before ? before.x + before.w + GAP : 0;
    const w = (size.w / size.h) * height;
    boxes.push({ x, y: row * (height + GAP), w, h: height });
    width = Math.max(width, x + w);
  });
  const used = Math.ceil(sizes.length / perRow);
  return { size: { w: width, h: used * height + (used - 1) * GAP }, boxes };
}

/** The boxes of the pictures side by side in the place `placeOf` gives for a block of their size: in as many rows as lets them be largest. */
function sideBySide(sizes: readonly Size[], placeOf: (size: Size) => Box): Box[] {
  let best: Box[] = [];
  let tallest = 0;
  for (let rows = 1; rows <= Math.max(1, Math.ceil(Math.sqrt(sizes.length))); rows++) {
    const { size, boxes } = arranged(sizes, rows);
    const place = placeOf(size);
    const scale = place.w / size.w;
    const made = boxes.map((box) => ({ x: Math.round(place.x + box.x * scale), y: Math.round(place.y + box.y * scale), w: Math.max(1, Math.round(box.w * scale)), h: Math.max(1, Math.round(box.h * scale)) }));
    if ((made[0]?.h ?? 0) > tallest) [best, tallest] = [made, made[0]?.h ?? 0];
  }
  return best;
}

/** The empty slot a picture may take under a point of the slide. */
export function slotUnder(session: EditorSession, at: { x: number; y: number }, zoom = 1): Element | undefined {
  const id = hitAt(itemsOf(session), at, zoom);
  if (id === null) return undefined;
  const slot = slotToFill({ ...shownSlide(session), selection: [id] }, "none");
  return slot?.id === id ? slot : undefined;
}

/** Puts the pictures on the shown slide and selects them. `at` is where the pointer was, when they were dropped or pasted there. Answers their ids, in order. */
export function insertPictures(session: EditorSession, pictures: readonly Picture[], at?: { x: number; y: number }): string[] {
  if (pictures.length === 0) return [];
  const slide = session.state.slideId;
  const operations: Operations = [];
  const filled: string[] = [];
  let on: PlaceOn = shownSlide(session);
  const prefers = (picture: Picture, share?: number): Size => preferredBox(picture.size, on.size, share);
  const add = (made: readonly { picture: Picture; box: Box }[], slot?: Element): void => {
    const elements = made.map(({ picture, box }, i) => ({ ...imageElement(picture.path, box, picture.alt), ...behaviour(picture), ...(slot && i === 0 ? { placeholder: slot.placeholder } : {}) }) as Element);
    const above = slot ? { at: on.elements.findIndex((element) => element.id === slot.id) + 1 } : {};
    operations.push(["add_elements", { slide, elements, ...above }]);
    if (slot) operations.push(["delete_elements", { slide, ids: [slot.id] }]);
  };

  const under = at ? slotUnder(session, at) : undefined;
  let rest = [...pictures];
  if (at && !under && !slotToFill(on, "none")) {
    const boxes = sideBySide(rest.map((picture) => prefers(picture, 0.5)), (size) => aroundPoint(at, size, on.size));
    add(rest.map((picture, i) => ({ picture, box: boxes[i] as Box })));
    rest = [];
  }
  if (under) on = { ...on, selection: [under.id] };
  while (rest.length > 0) {
    const slot = slotToFill(on, "picture");
    const place = placeNew(on, { w: 1, h: 1 }, { slots: "picture", fit: "fill" }).box;
    if (slot?.type === "image") {
      const picture = rest.shift() as Picture;
      const look = picture.animation ? { ...containIn(place, { w: picture.size.w * 10, h: picture.size.h * 10 }, true), crop: null, ...behaviour(picture) } : { crop: coverCrop(picture.size, place) };
      operations.push(["patch_elements", { slide, patches: [{ id: slot.id, patch: { src: picture.path, alt: picture.alt, ...look } as never }] }]);
      filled.push(slot.id);
      // The next picture finds this slot taken.
      on = { ...on, selection: [], elements: on.elements.map((element) => (element.id === slot.id ? ({ ...element, src: picture.path } as Element) : element)) };
      continue;
    }
    const boxes = sideBySide(rest.map((picture) => prefers(picture)), (size) => (slot ? containIn(place, size, false) : placeNew(on, size).box));
    add(rest.map((picture, i) => ({ picture, box: boxes[i] as Box })), slot);
    rest = [];
  }

  const done = session.run(() => session.core.applyBatch(operations));
  if (!done) return [];
  const added = done.flatMap((applied, i) => (operations[i]?.[0] === "add_elements" ? ((applied.output as { ids?: string[] }).ids ?? []) : []));
  const ids = [...filled, ...added];
  session.setTool("select");
  session.select(ids);
  return ids;
}

/** A box of this size with its middle at the point, kept on the slide (smaller when the slide is). */
function aroundPoint(at: { x: number; y: number }, size: Size, slide: Size): Box {
  const scale = Math.min(1, slide.w / size.w, slide.h / size.h);
  const [w, h] = [size.w * scale, size.h * scale];
  return { x: Math.round(Math.min(Math.max(at.x - w / 2, 0), slide.w - w)), y: Math.round(Math.min(Math.max(at.y - h / 2, 0), slide.h - h)), w, h };
}
