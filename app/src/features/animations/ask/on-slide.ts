// Puts an animation on a new slide at the end of a deck: a picture as large as the slide lets it be. The deck is saved as one change, and
// its Undo writes the deck as it was, while nothing else changed in it.

import { DeckEngine, loadSlides } from "@kasten-slides/wasm";

import type { VaultClient } from "../../../lib/vault/types";
import { deckFilesChanged } from "../../slides/events";
import { flushPath } from "../../workspace/page/open-page";
import { NoLongerFits } from "../../workspace/take-back";

type Slide = Parameters<DeckEngine["apply"]>[1];

/** Where a picture of `w` by `h` stands on a slide: whole, and in the middle. */
export function placeIn(slide: { w: number; h: number }, picture: { w: number; h: number }): { x: number; y: number; w: number; h: number } {
  const scale = Math.min(slide.w / picture.w, slide.h / picture.h);
  const [w, h] = [Math.round(picture.w * scale), Math.round(picture.h * scale)];
  return { x: Math.round((slide.w - w) / 2), y: Math.round((slide.h - h) / 2), w, h };
}

/** Adds the slide. Answers how to take it out again. */
export async function addToDeck(client: VaultClient, deck: string, picture: { path: string; title: string; width: number; height: number }): Promise<{ takeOut(): Promise<void> }> {
  // It may be open, with edits that are not in its file yet.
  await flushPath(deck);
  const [file] = await Promise.all([client.deck(deck), loadSlides()]);
  const engine = DeckEngine.open(file.text);
  let text: string;
  try {
    const { slide } = engine.apply("add_slide", { layout: "blank" }).output;
    const element = { type: "image", id: "", src: picture.path, alt: picture.title, ...placeIn(engine.deck.size, { w: picture.width, h: picture.height }) };
    engine.apply("add_elements", { slide, elements: [element] } as Slide as never);
    text = engine.save();
  } finally {
    engine.dispose();
  }
  await client.saveDecks({ message: `Added “${picture.title}”`, edits: [{ path: deck, baseHash: file.hash, text }] });
  deckFilesChanged([deck]);
  const { text: saved } = await client.deck(deck);
  return {
    async takeOut() {
      await flushPath(deck);
      const now = await client.deck(deck);
      if (now.text !== saved) throw new NoLongerFits("The deck changed since. Delete the slide there.");
      await client.saveDecks({ message: `Took out “${picture.title}”`, edits: [{ path: deck, baseHash: now.hash, text: file.text }] });
      deckFilesChanged([deck]);
    },
  };
}
