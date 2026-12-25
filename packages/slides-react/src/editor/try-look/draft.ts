// The shown slide with a look on it, worked out on a deck of that one slide, so the person's deck, its undo and its saving are not touched.
// What was worked out is kept until the deck changes, so going back over a list costs nothing.

import { type Deck, DeckEngine, type Slide } from "@kasten-slides/wasm";

import { boxOf } from "../../theme/box.ts";
import type { EditorSession } from "../session/session.ts";
import type { Tried } from "./tried.ts";

export type Operations = Parameters<DeckEngine["applyBatch"]>[0];

/** A look to try: what it is called, and what picking it does to the shown slide, or the slide as it would be where that is known already. */
export type Look = { name: string } & ({ operations: Operations } | { slide: Slide });

/** Where everything on the slide stands, as one text to compare. */
const placesOf = (theme: Deck["theme"], slide: Slide): string =>
  JSON.stringify(slide.elements.map((element) => [element.id, boxOf(theme, slide.layout, element), "rotation" in element ? element.rotation : 0, element.type === "group" ? element.children : 0]));

export class Draft {
  private readonly session: EditorSession;
  private engine: DeckEngine | null = null;
  private deck: Deck | null = null;
  private slideId = "";
  private places = "";
  private readonly kept = new Map<string, Tried | null>();

  constructor(session: EditorSession) {
    this.session = session;
  }

  /** Opens the deck of one slide ahead of the first look. */
  warm(): DeckEngine | null {
    const { deck, slide } = this.session;
    if (deck !== this.deck || slide.id !== this.slideId) {
      this.dispose();
      this.deck = deck;
      this.slideId = slide.id;
      this.places = placesOf(deck.theme, slide);
      try {
        this.engine = DeckEngine.open(JSON.stringify({ ...deck, slides: [slide], sections: [] }));
      } catch {
        // A slide that cannot stand alone has no looks to try; the list still applies them.
        this.engine = null;
      }
    }
    return this.engine;
  }

  /** The slide with this look; null when it cannot be worked out. */
  of(look: Look): Tried | null {
    const engine = this.warm();
    const key = JSON.stringify("slide" in look ? look.slide : look.operations);
    let tried = this.kept.get(key);
    if (tried === undefined) {
      tried = this.finish("slide" in look ? { ...this.session.deck, slides: [look.slide] } : engine && this.work(engine, look.operations));
      this.kept.set(key, tried);
    }
    return tried;
  }

  private work(engine: DeckEngine, operations: Operations): Deck | null {
    try {
      engine.applyBatch(operations);
      const { deck } = engine;
      // Back to the slide as it is, for the next look.
      engine.undo();
      return deck;
    } catch {
      // A look the engine refuses is not shown; picking it says why.
      return null;
    }
  }

  private finish(deck: Deck | null): Tried | null {
    const slide = deck?.slides[0];
    if (!deck || !slide) return null;
    return { theme: deck.theme, slides: [slide], size: deck.size, present: deck.present, moved: placesOf(deck.theme, slide) !== this.places };
  }

  dispose(): void {
    this.engine?.dispose();
    this.engine = null;
    this.deck = null;
    this.kept.clear();
  }
}
