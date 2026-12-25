// A new deck from slides picked anywhere: one act with one Undo. The copies are slides of their own from then on.

import { useWorkspace } from "../../workspace/store";
import { forgetPath } from "../../workspace/tabs";
import type { SlideRef } from "./slide-ref";
import { slidesWord } from "./words";

/** A name for a deck of these slides, without the signs a title may not have. */
export function newDeckName(refs: readonly SlideRef[]): string {
  const titles = new Set(refs.map((ref) => ref.deckTitle.replace(/[[\]|\s]+/g, " ").trim()));
  const [only] = titles;
  return titles.size === 1 && only ? `Slides from ${only}` : "Slides from several decks";
}

/** Makes a deck of the slides, in the order they were picked, and opens it in a tab of its own; false when it did not work, which is said. */
export async function newDeckFrom(refs: readonly SlideRef[], project: string | null = null): Promise<boolean> {
  const { client, toast, openPath } = useWorkspace.getState();
  if (!client) return false;
  const title = newDeckName(refs);
  try {
    // The slide engine comes with the first copy.
    const { copySlides } = await import("./copy-slides");
    const { path, undo } = await copySlides(client, refs, { newDeck: title, project }, "deck");
    const run: typeof undo.run = async (tell) => {
      const done = await undo.run(tell);
      // The tab of a deck that is gone steps back.
      useWorkspace.setState((s) => ({ layout: forgetPath(s.layout, path) }));
      return done;
    };
    toast(`Made “${title}” with ${slidesWord(refs.length)}`, { label: "Undo", ...undo, run });
    openPath(path, "tab");
    return true;
  } catch (error) {
    toast(`Could not make the deck: ${error instanceof Error ? error.message : String(error)}`, "failed");
    return false;
  }
}
