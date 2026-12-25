// The built-in designs as the New deck window draws them: each is the deck it would make, with its example slides, made one at a time as
// its card comes into view, so that opening the window never waits for all of them.

import { DeckEngine, builtInThemes, loadSlides, themeCards } from "@kasten-slides/wasm";
import type { Deck, ThemeCard } from "@kasten-slides/wasm";
import { useEffect, useState } from "react";

/** What the sample decks are called on their title slide: the card says what a title looks like in the design. */
const SAMPLE_TITLE = "Your title";

export interface Design {
  name: string;
  /** What it is for, and whether it is kept from an earlier version. */
  card: ThemeCard | undefined;
}

/** The designs by name; a few that are always there until the engine has loaded. */
export function useDesigns(): readonly Design[] {
  const [designs, setDesigns] = useState<readonly Design[]>(() => ["Light", "Dark"].map((name) => ({ name, card: undefined })));
  useEffect(() => {
    let live = true;
    loadSlides().then(
      () => {
        if (!live) return;
        const cards = new Map(themeCards().map((card) => [card.name, card]));
        setDesigns(builtInThemes().map((name) => ({ name, card: cards.get(name) })));
      },
      // Creating the deck loads it again, and says what is wrong.
      () => {},
    );
    return () => {
      live = false;
    };
  }, []);
  return designs;
}

const made = new Map<string, Deck | null>();
/** Decks kept: every design in a shape or two. */
const MOST = 60;
let last: Promise<unknown> = Promise.resolve();

/** Makes one after the one asked for before it, with a breath between them for the window to draw and to hear keys. */
function make(key: string, name: string, size: { w: number; h: number }, purpose: string | undefined, wanted: () => boolean): Promise<Deck | null> {
  const next = last.then(async () => {
    await loadSlides();
    await new Promise((resolve) => setTimeout(resolve));
    const kept = made.get(key);
    if (kept !== undefined || !wanted()) return kept ?? null;
    let deck: Deck | null = null;
    try {
      const engine = DeckEngine.create(SAMPLE_TITLE, name, 1, { size, examples: true, ...(purpose ? { purpose } : {}) });
      deck = engine.deck;
      engine.dispose();
    } catch {
      // A design that cannot be drawn is still offered by its name.
    }
    made.set(key, deck);
    if (made.size > MOST) made.delete(made.keys().next().value!);
    return deck;
  });
  // One that failed does not stop those after it.
  last = next.catch(() => null);
  return next;
}

/** The deck of a design at this size, with its example slides or those of a talk for `purpose`, once it is wanted; null until it is made. */
export function useDesignDeck(name: string, { w, h }: { w: number; h: number }, wanted: boolean, purpose?: string): Deck | null {
  const key = `${name}|${w}x${h}|${purpose ?? ""}`;
  const [deck, setDeck] = useState<Deck | null>(() => made.get(key) ?? null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    make(key, name, { w, h }, purpose, () => live).then(
      (now) => live && now && setDeck(now),
      // The card keeps its name.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [key, name, w, h, purpose, wanted]);
  return deck;
}
