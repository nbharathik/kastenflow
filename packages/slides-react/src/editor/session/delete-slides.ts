// Deleting the slides picked, and saying so with a way back. Nothing is asked first: the notice's Undo, and Ctrl+Z, bring them back.

import { shortTitle } from "../filmstrip/slide-name.ts";
import type { EditorSession } from "./session.ts";

/** How much of a title a notice holds. */
const IN_A_NOTICE = 40;

/**
 * Deletes slides (those picked, unless others are named) and tells the person. The notice's Undo takes back this step and no other: once
 * something else was changed it no longer fits, and Ctrl+Z goes back step by step. Answers how many were deleted.
 */
export function deleteSlides(session: EditorSession, ids: readonly string[] = session.state.slideSelection): number {
  const before = session.deck.slides;
  session.slides.remove([...ids]);
  const left = new Set(session.deck.slides.map((slide) => slide.id));
  const gone = before.filter((slide) => !left.has(slide.id));
  const first = gone[0];
  // A deck keeps at least one slide: a refusal has been said already.
  if (!first) return 0;
  const { revision } = session.state;
  const fits = () => !session.ended && session.state.revision === revision;
  session.host.notify?.(gone.length === 1 ? `Deleted “${shortTitle(first, IN_A_NOTICE)}”` : `Deleted ${gone.length} slides`, {
    label: "Undo",
    fits,
    run: () => {
      if (!fits()) return false;
      session.undo();
      return true;
    },
  });
  return gone.length;
}
