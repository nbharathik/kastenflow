// Putting something new on the shown slide: where it goes is `placement.ts`'s
// answer, and this makes the one step of undo that puts it there. A menu, the
// insert palette, a paste, a drop and a dialog all come here.

import type { Element } from "@kasten-slides/wasm";

import { toEmbedUrl } from "../embed/embed-url.ts";
import { type CompositeKind, type Source, compositeSpec, embedSize, newComposite } from "./composite-kinds.ts";
import { addEmbedPoster } from "./embed-poster.ts";
import { type PlaceHow, type PlaceOn, type Placed, placeNew, slotAt } from "./placement.ts";
import type { EditorSession } from "./session/session.ts";
import type { Box } from "./session/types.ts";

/** The shown slide, for `placement.ts`. */
export function shownSlide(session: EditorSession): PlaceOn {
  const { deck, state } = session;
  const { layout, elements } = session.slide;
  return { theme: deck.theme, layout, elements, size: deck.size, selection: state.selection };
}

/** Where on the shown slide an element of this size goes when it takes no slot. */
export const freeBox = (session: EditorSession, size: { w: number; h: number }): Box => placeNew({ ...shownSlide(session), selection: [] }, size).box;

export interface InsertHow extends PlaceHow {
  /** The middle of it, where the pointer was: it stays there, whatever is free. An empty slot under the pointer takes a thing that goes in slots. */
  at?: { x: number; y: number } | undefined;
}

/**
 * Adds an element to the shown slide, where `placeNew` says: in the empty slot
 * it suits, or in the free place, at the size given (shrunk if the place is
 * small). It is selected afterwards, and the whole is one step of undo.
 * Resolves to its id.
 */
export function insertPlaced(session: EditorSession, element: Element, size: { w: number; h: number }, how: InsertHow = {}): string | undefined {
  const under = how.at && how.slots && how.slots !== "none" ? slotAt(shownSlide(session), how.at) : undefined;
  if (how.at && !under) return session.elements.insert([{ ...element, ...centredAt(session, size, how.at) } as Element])[0];
  return putIn(session, placeNew(under ? { ...shownSlide(session), selection: [under.id] } : shownSlide(session), size, how), (box) => boxed(element, box));
}

/** An element in a box it was not made for: a table's columns and rows share it again. */
export const boxed = (element: Element, box: Box): Element => (element.type === "table" ? tableIn(element, box) : ({ ...element, ...box } as Element));

/** Puts what `make` makes of the box in the place: in the slot's stead when the place is an empty slot, in one step of undo. Resolves to its id. */
export function putIn(session: EditorSession, place: Placed, make: (box: Box) => Element): string | undefined {
  const element = make(place.box);
  const { slot } = place;
  if (!slot) return session.elements.insert([element])[0];
  const slide = session.state.slideId;
  const at = session.slide.elements.findIndex((e) => e.id === slot.id) + 1;
  // A group is where its parts are, so it cannot stand for the slot; anything else does, and goes with the slot when the layout changes.
  const filled = element.type === "group" ? element : ({ ...element, placeholder: slot.role } as Element);
  const done = session.run(() =>
    session.core.applyBatch([
      ["add_elements", { slide, elements: [filled], at }],
      ["delete_elements", { slide, ids: [slot.id] }],
    ]),
  );
  const ids = (done?.[0]?.output as { ids?: string[] } | undefined)?.ids ?? [];
  if (ids.length > 0) {
    session.setTool("select");
    session.select(ids);
  }
  return ids[0];
}

/** A table made for one box, in another: its columns share the width again. */
function tableIn(element: Extract<Element, { type: "table" }>, box: Box): Element {
  const width = element.columns.reduce((sum, column) => sum + column, 0) || 1;
  const height = element.rows.reduce((sum, row) => sum + (row.height ?? 0), 0) || 1;
  return { ...element, ...box, columns: element.columns.map((column) => (column * box.w) / width), rows: element.rows.map((row) => ({ ...row, height: ((row.height ?? 0) * box.h) / height })) } as Element;
}

/** A box of this size with its middle at a point of the slide (where the pointer was), kept on the slide. */
function centredAt(session: EditorSession, size: { w: number; h: number }, at: { x: number; y: number }): Box {
  const { w, h } = session.deck.size;
  const width = Math.min(size.w, w);
  const height = Math.min(size.h, h);
  return { x: Math.round(Math.min(Math.max(at.x - width / 2, 0), w - width)), y: Math.round(Math.min(Math.max(at.y - height / 2, 0), h - height)), w: width, h: height };
}

/** How a composite goes on a slide: the slot it may take, what it does with that, and the corner it belongs in. */
export function placeHow(kind: CompositeKind): PlaceHow {
  const spec = compositeSpec(kind);
  return { slots: kind === "code" ? "code" : spec.small ? "none" : "block", fit: spec.fit ?? "contain", corner: spec.corner };
}

/** Whether a new chart says itself what it is about: where the slide has a title, it would say that twice. */
export const chartSaysTitle = (session: EditorSession): boolean => !session.slide.elements.some((element) => element.placeholder === "title");

/**
 * Adds a new composite of a kind, with something in it to look at and change. `source` is the address a page or a video is made from.
 * A link to a video site (YouTube, Vimeo, Loom) is an embed whichever way it came, even from the video dialog, in a 16:9 box, and a
 * YouTube or Vimeo one gets its thumbnail as its poster once the host has fetched it.
 */
export function insertComposite(session: EditorSession, kind: CompositeKind, source?: Source, at?: { x: number; y: number }): string | undefined {
  const link = (kind === "embed" || kind === "video") && source?.address ? toEmbedUrl(source.address) : null;
  if (kind === "embed" || (kind === "video" && link?.kind === "video")) {
    const id = insertPlaced(session, newComposite("embed", source), embedSize(false, link?.kind === "video"), { slots: "block", at });
    if (id !== undefined && source?.address && link?.kind === "video") void addEmbedPoster(session, id, source.address);
    return id;
  }
  const ownTitle = kind === "chart" && chartSaysTitle(session);
  return insertPlaced(session, newComposite(kind, ownTitle ? { ...source, ownTitle } : source), compositeSpec(kind).size, { ...placeHow(kind), at });
}
