// Doing an idea, and putting a ready-made part on the slide: each is one engine call, so each is one step of undo.

import type { DeckEngine, Element, PartItem } from "@kasten-slides/wasm";

import { shownSlide } from "../insert-composite.ts";
import { type Placed, placeNew } from "../placement.ts";
import type { EditorSession } from "../session/session.ts";
import { type BlockKind, blockSpec } from "./blocks.ts";
import { isEmptySlot } from "./content.ts";
import type { Idea } from "./ideas.ts";

/** Lays the idea on the slide it was worked out for. Answers whether it was done. */
export function applyIdea(session: EditorSession, idea: Idea): boolean {
  return session.run(() => session.core.applyBatch(idea.operations)) !== undefined;
}

/** Whether something other than the title is on the slide. A slot nobody filled is nothing. */
const holdsMore = (elements: readonly Element[]): boolean => elements.some((element) => element.placeholder !== "title" && !isEmptySlot(element));

/**
 * The place for a part beside other things: the empty slot it suits, or else the free place. Undefined when the room under the title is its
 * own, unless the person has picked a slot for it.
 */
function placeBeside(session: EditorSession, kind: BlockKind): Placed | undefined {
  const { w, h } = session.deck.size;
  const { size } = blockSpec(kind);
  const place = placeNew(shownSlide(session), { w: Math.round(w * size.w), h: Math.round(h * size.h) }, { slots: "block", fit: "fill" });
  return holdsMore(session.slide.elements) || (place.slot && session.state.selection.includes(place.slot.id)) ? place : undefined;
}

/** What puts a part on the shown slide, with these words or else with its own. */
export function blockSteps(session: EditorSession, kind: BlockKind, items?: readonly PartItem[]): Parameters<DeckEngine["applyBatch"]>[0] {
  const slide = session.slide.id;
  const place = placeBeside(session, kind);
  const steps: Parameters<DeckEngine["applyBatch"]>[0] = [["add_part", { slide, part: kind, ...(items ? { items: [...items] } : {}), ...(place ? { area: place.box } : {}) }]];
  // A group is where its parts are, so it cannot stand for the slot: the slot it is put in goes.
  if (place?.slot) steps.unshift(["delete_elements", { slide, ids: [place.slot.id] }]);
  return steps;
}

/** Puts a part on the shown slide, selected. Answers its id. */
export function insertBlock(session: EditorSession, kind: BlockKind, items?: readonly PartItem[]): string | undefined {
  const done = session.run(() => session.core.applyBatch(blockSteps(session, kind, items)));
  const id = (done?.at(-1)?.output as { id?: string } | undefined)?.id;
  if (id === undefined) return undefined;
  session.setTool("select");
  session.select([id]);
  return id;
}
