// Doing an idea, and putting a ready-made part on the slide: each is one engine call, so each is one step of undo.

import type { Element } from "@kasten-slides/wasm";

import { freeBox } from "../insert-composite.ts";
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

/** Puts a part on the shown slide, selected: under the title when that room is free, else in the largest free place. Answers its id. */
export function insertBlock(session: EditorSession, kind: BlockKind): string | undefined {
  const { w, h } = session.deck.size;
  const { size } = blockSpec(kind);
  const area = holdsMore(session.slide.elements) ? { area: freeBox(session, { w: Math.round(w * size.w), h: Math.round(h * size.h) }) } : {};
  const done = session.run(() => session.core.apply("add_part", { slide: session.slide.id, part: kind, ...area }));
  if (!done) return undefined;
  session.setTool("select");
  session.select([done.output.id]);
  return done.output.id;
}
