// Putting blocks of a page on the shown slide, however they came: dragged by their handle, dragged as words, or pasted. They go where
// `target.ts` says, as elements in the deck's look, in one step of undo. What does not fit at a size that can be read is offered on a next slide.

import type { Element, Slide } from "@kasten-slides/wasm";

import { insertPage } from "../../pages/insert.ts";
import { hitAt, itemsOf } from "../canvas/geometry.ts";
import { coverCrop } from "../gallery/crop.ts";
import type { PageBlocks } from "../host.ts";
import type { EditorSession } from "../session/session.ts";
import { loneEmbed } from "./embeds.ts";
import { type MadeElement, type Ready, blockSource, makeBlocks, readyBlocks } from "./make.ts";
import { offerRest } from "./rest.ts";
import { type Target, targetOf } from "./target.ts";

type Operations = Parameters<EditorSession["core"]["applyBatch"]>[0];
type Point = { x: number; y: number };

/** Where blocks let go at `at` (in slide units) would go on the shown slide. */
export function placeAt(session: EditorSession, markdown: string, at?: Point, zoom = 1): Target | null {
  const { deck, state, slide } = session;
  const under = at ? hitAt(itemsOf(session), at, zoom) : null;
  return targetOf({ theme: deck.theme, layout: slide.layout, elements: slide.elements, size: deck.size, selection: state.selection }, markdown, under);
}

/** The step that puts what was made in its place, and the slot whose own element holds a part of it afterwards. */
export function putOperations(slide: Slide, ready: Ready, target: Target, made: readonly MadeElement[]): { operations: Operations; kept: string[] } {
  const { slot } = target;
  const operations: Operations = [];
  const sourced = ({ element, markdown }: MadeElement, extra: object = {}): Element => {
    const held = { ...element, ...extra } as Element;
    return { ...held, source: blockSource(ready, markdown, held) } as Element;
  };
  const [first, ...others] = made;
  if (!slot || !first) return { operations: made.length > 0 ? [["add_elements", { slide: slide.id, elements: made.map((one) => sourced(one)) }]] : [], kept: [] };
  const above = { at: slide.elements.findIndex((element) => element.id === slot.id) + 1 };
  const add = (list: readonly Element[]) => list.length > 0 && operations.push(["add_elements", { slide: slide.id, elements: [...list], ...above }]);

  if (slot.type === "text" && first.element.type === "text") {
    // The slot's own box takes the words, so they keep its look and go with it when the layout changes.
    const { text } = first.element;
    const beside = others.length > 0 ? { x: first.element.x, y: first.element.y, w: first.element.w, h: target.box.h } : {};
    const patch = { text: { ...slot.text, paragraphs: text.paragraphs, ...(text.fit ? { fit: text.fit } : {}) }, ...beside };
    operations.push(["patch_elements", { slide: slide.id, patches: [{ id: slot.id, patch: { ...patch, source: blockSource(ready, first.markdown, { ...slot, ...patch } as Element) } as never }] }]);
    add(others.map((one) => sourced(one)));
    return { operations, kept: [slot.id] };
  }
  if (slot.type === "image" && first.element.type === "image" && others.length === 0) {
    const size = ready.sizes[first.element.src];
    const crop = size && !ready.embeds.diagrams.has(first.element.src) ? coverCrop({ w: size[0], h: size[1] }, target.box) : null;
    const { id: _id, type: _type, x: _x, y: _y, w: _w, h: _h, ...picture } = first.element;
    const patch = { ...picture, crop };
    operations.push(["patch_elements", { slide: slide.id, patches: [{ id: slot.id, patch: { ...patch, source: blockSource(ready, first.markdown, { ...slot, ...patch } as Element) } as never }] }]);
    return { operations, kept: [slot.id] };
  }
  // A group is where its parts are, so it cannot stand for the slot; anything else does, and goes with it when the layout changes.
  add([sourced(first, first.element.type === "group" ? {} : { placeholder: slot.placeholder }), ...others.map((one) => sourced(one))]);
  operations.push(["delete_elements", { slide: slide.id, ids: [slot.id] }]);
  return { operations, kept: [] };
}

/** Puts blocks of a page on the shown slide; `at` is where they were let go, in slide units. Resolves to the ids of what was made. */
export async function putBlocks(session: EditorSession, { page, markdown }: PageBlocks, at?: Point, zoom = 1): Promise<string[]> {
  const { slideId } = session.state;
  // The slot is told by where the pointer is now: the pages are read in a moment, and the slide may be drawn at another place by then.
  const under = at ? hitAt(itemsOf(session), at, zoom) : null;
  const shown = loneEmbed(markdown);
  if (shown !== null) {
    const name = shown.split("#")[0]?.trim().toLowerCase() ?? "";
    // A page shown inside the page is shown on the slide too.
    const found = (await session.host.listPages?.())?.find((one) => one.title.toLowerCase() === name || one.path.toLowerCase().replace(/\.(?:md|markdown)$/, "") === name.replace(/\.(?:md|markdown)$/, ""));
    if (found) {
      const id = await insertPage(session, { mode: "embed", page: found }).catch(() => undefined);
      // A page that cannot be read is a link to it, below.
      if (id !== undefined) return [id];
    }
  }
  const ready = await readyBlocks(session.host, page, markdown);
  const { deck, state } = session;
  const slide = deck.slides.find((one) => one.id === slideId);
  if (!slide) {
    session.host.notify?.("The slide is gone, so nothing was put on it.", "failed");
    return [];
  }
  const on = { theme: deck.theme, layout: slide.layout, elements: slide.elements, size: deck.size, selection: state.slideId === slideId ? state.selection : [] };
  const target = targetOf(on, ready.markdown, under);
  const title = target?.slot?.placeholder === "title" || target?.slot?.placeholder === "subtitle";
  const { made, rest } = target ? makeBlocks(deck, ready, ready.markdown, target, title ? { all: true } : {}) : { made: [], rest: ready.markdown };
  let ids: string[] = [];
  if (target && made.length > 0) {
    const { operations, kept } = putOperations(slide, ready, target, made);
    const done = session.run(() => session.core.applyBatch(operations));
    if (!done) return [];
    ids = [...kept, ...done.flatMap((applied, i) => (operations[i]?.[0] === "add_elements" ? ((applied.output as { ids?: string[] }).ids ?? []) : []))];
    if (session.state.slideId === slideId) {
      session.setTool("select");
      session.select(ids);
    }
  }
  if (rest) offerRest(session, { slide: slideId, ids, ready, rest });
  return ids;
}
