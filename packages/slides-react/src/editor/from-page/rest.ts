// What of a page's blocks did not fit on the slide they were put on: it is offered on a next slide, and is never dropped without a word.

import type { Element, Slide, Theme } from "@kasten-slides/wasm";
import type { PlaceholderDef } from "@kasten-slides/wasm";

import { layoutOf } from "../../theme/index.ts";
import { kindOfRole } from "../layouts/slots.ts";
import type { EditorSession } from "../session/session.ts";
import { type Ready, blockSource, makeBlocks } from "./make.ts";

export interface RestOffer {
  /** The slide it did not fit on, and what was made there. */
  slide: string;
  ids: readonly string[];
  ready: Ready;
  /** The Markdown that is left. */
  rest: string;
  /** The slides it went on. Undone, they are not in the deck and the offer stands again. */
  added: readonly string[];
}

interface Held {
  offer: RestOffer | null;
  /** How many views show offers. */
  views: number;
  listeners: Set<() => void>;
}

const all = new WeakMap<EditorSession, Held>();

function heldOf(session: EditorSession): Held {
  let held = all.get(session);
  if (!held) all.set(session, (held = { offer: null, views: 0, listeners: new Set() }));
  return held;
}

function set(session: EditorSession, offer: RestOffer | null): void {
  const held = heldOf(session);
  held.offer = offer;
  for (const listener of [...held.listeners]) listener();
}

export const heldOffer = (session: EditorSession): RestOffer | null => heldOf(session).offer;

/** Follows the offer as something that shows it. Returns how to stop. */
export function watchOffer(session: EditorSession, listener: () => void): () => void {
  const held = heldOf(session);
  held.views += 1;
  held.listeners.add(listener);
  return () => {
    held.views -= 1;
    held.listeners.delete(listener);
  };
}

/** The offer that stands on the shown slide: what was made there still is there, and the rest is on no slide yet. */
export function offerShown(session: EditorSession): RestOffer | null {
  const offer = heldOffer(session);
  if (!offer || offer.slide !== session.state.slideId) return null;
  if (offer.added.some((id) => session.deck.slides.some((slide) => slide.id === id))) return null;
  const here = new Set(session.slide.elements.map((element) => element.id));
  return offer.ids.length === 0 || offer.ids.some((id) => here.has(id)) ? offer : null;
}

/** Offers the rest where the person sees it; with nothing there to show an offer it goes on a next slide at once. */
export function offerRest(session: EditorSession, offer: Omit<RestOffer, "added">): void {
  const held = heldOf(session);
  set(session, { ...offer, added: [] });
  if (held.views > 0) return;
  if (addRest(session)) session.host.notify?.("The rest is on the next slide.");
}

export const dropOffer = (session: EditorSession): void => set(session, null);

const takesWords = (slot: PlaceholderDef): boolean => kindOfRole(slot.role) === "body" && slot.style !== "code" && slot.kind !== "image";

/** The layout a slide with the rest gets, and its slot for words: the slide's own when it has one such slot, else the plain one of a title and a body. */
function layoutFor(theme: Theme, slide: Slide): { layout: string; slot: PlaceholderDef } | null {
  const own = layoutOf(theme, slide.layout);
  const candidates = [own && own.placeholders.filter((slot) => slot.kind === "image" || !["title", "subtitle", "caption"].includes(kindOfRole(slot.role))).length === 1 ? own : undefined, layoutOf(theme, "title-body"), ...theme.layouts];
  for (const layout of candidates) {
    const slot = layout?.placeholders.find(takesWords);
    if (layout && slot) return { layout: layout.name, slot };
  }
  return null;
}

/** The title again for the next slide: its words and look, and none of its steps. */
function titleAgain(slide: Slide): Element[] {
  const title = slide.elements.find((element) => element.placeholder === "title");
  if (!title) return [];
  const { stepStates: _states, stepFx: _fx, source: _source, ...rest } = title;
  return [{ ...rest, id: "" } as Element];
}

/** The slides that take the rest, as many as it needs. */
export function restSlides(session: EditorSession, { slide: id, ready, rest }: Pick<RestOffer, "slide" | "ready" | "rest">): Slide[] {
  const { deck } = session;
  const slide = deck.slides.find((one) => one.id === id);
  const found = slide && layoutFor(deck.theme, slide);
  if (!slide || !found) return [];
  const { slot, layout } = found;
  const place = { box: { x: slot.x, y: slot.y, w: slot.w, h: slot.h }, style: slot.style, list: slot.list ?? null };
  const out: Slide[] = [];
  let left = rest;
  while (left) {
    let made = makeBlocks(deck, ready, left, place, { force: true });
    // A slide of its own always takes something; if it should not, all of it goes on this one rather than nowhere.
    if (made.made.length === 0 || made.rest.length >= left.length) made = makeBlocks(deck, ready, left, place, { all: true });
    const elements = made.made.map(({ element, markdown }) => {
      const words = element.type === "text";
      const alone = words && made.made.length === 1;
      const held = { ...element, ...(words ? { placeholder: slot.role } : {}), ...(alone ? { x: null, y: null, w: null, h: null } : {}) } as Element;
      return { ...held, source: blockSource(ready, markdown, held) } as Element;
    });
    out.push({ id: "", layout, elements: [...titleAgain(slide), ...elements] });
    left = made.rest;
  }
  return out;
}

/** Puts the rest on a slide after this one, or on as many as it takes, as one step of undo. */
export function addRest(session: EditorSession): boolean {
  const offer = heldOffer(session);
  if (!offer) return false;
  const slides = restSlides(session, offer);
  if (slides.length === 0) return false;
  const done = session.run(() => session.core.apply("add_slides", { slides, after: offer.slide }));
  const added = done?.output.slides ?? [];
  if (!added[0]) return false;
  set(session, { ...offer, added });
  session.goTo(added[0]);
  return true;
}
