// Small decks for the tests of this folder.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { type Deck, DeckEngine, loadSlides } from "@kasten-slides/wasm";

import type { VaultClient } from "../../../lib/vault/types";
import type { SlideRef } from "./slide-ref";

export const loadEngine = async (): Promise<void> => void (await loadSlides(await readFile(join(import.meta.dirname, "../../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm"))));

/** A deck of `count` slides that say their name; `edit` changes it as the file would have it. */
export function deckText(title: string, count: number, theme = "Light", edit: (deck: Deck) => void = () => {}): string {
  const engine = DeckEngine.create(title, theme);
  while (engine.deck.slides.length < count) engine.apply("add_slide", { layout: "title-body" });
  const deck = structuredClone(engine.deck);
  deck.slides.forEach((slide, i) => {
    slide.id = `s-${title.toLowerCase()}000${i + 1}`;
    slide.notes = `${title} ${i + 1}`;
  });
  edit(deck);
  const text = DeckEngine.open(JSON.stringify(deck)).save();
  engine.dispose();
  return text;
}

/** A deck's file as it is written, marks and all. */
export const parsed = async (vault: Pick<VaultClient, "deck">, path: string) => JSON.parse((await vault.deck(path)).text) as Deck & Record<string, unknown>;
export const ref = (deck: string, slide: string): SlideRef => ({ deck, slide, title: "", deckTitle: "", number: 1, of: 3 });
export const notesOf = (deck: Deck): string[] => deck.slides.map((slide) => slide.notes ?? "");
