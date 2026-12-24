// Doing an idea, and putting a block on the slide: each is one engine call, so each is one step of undo.

import type { EditorSession } from "../session/session.ts";
import { putIn, shownSlide } from "../insert-composite.ts";
import { placeNew } from "../placement.ts";
import { type BlockKind, blockElement, blockSpec } from "./blocks.ts";
import type { Idea } from "./ideas.ts";

/** Lays the idea on the slide it was worked out for. Answers whether it was done. */
export function applyIdea(session: EditorSession, idea: Idea): boolean {
  const done = session.run(() => session.core.applyBatch(idea.operations));
  return done !== undefined;
}

/** Puts a block on the shown slide, in an empty slot for text or a picture or else in the free place, selected; answers the id of the group. */
export function insertBlock(session: EditorSession, kind: BlockKind): string | undefined {
  const spec = blockSpec(kind);
  const { w, h } = session.deck.size;
  const size = { w: Math.round(w * spec.size.w), h: Math.round(h * spec.size.h) };
  return putIn(session, placeNew(shownSlide(session), size, { slots: "block", fit: "fill" }), (box) => blockElement(kind, box, w));
}
