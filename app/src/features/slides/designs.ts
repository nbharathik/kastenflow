// The built-in designs as the New deck window draws them: each is the deck it would make, with its example slides, made one at a time as
// its card comes into view, so that opening the window never waits for all of them.

import { DeckEngine, UNTITLED, builtInThemes, loadSlides, themeCards } from "@kasten-slides/wasm";
import type { Deck, ThemeCard } from "@kasten-slides/wasm";
import { useEffect, useRef, useState } from "react";

import { leaveTitleEmpty } from "./make-deck";

/** What the sample decks are called on their title slide: the card says what a title looks like in the design. */
const SAMPLE_TITLE = "Your title";

export interface Design {
  name: string;
  /** What it is for, and whether it is kept from an earlier version. */
  card: ThemeCard | undefined;
}

/** Lets the window draw and hear keys before the next piece of work. */
const breath = () => new Promise<void>((resolve) => setTimeout(resolve));

/** The designs once they were read. They stay the same while the app runs, so later openings have them at once. */
let known: readonly Design[] | null = null;

/** The designs by name; a few that are always there until the engine has loaded. */
export function useDesigns(): readonly Design[] {
  const [designs, setDesigns] = useState<readonly Design[]>(() => known ?? ["Light", "Dark"].map((name) => ({ name, card: undefined })));
  useEffect(() => {
    if (known !== null) {
      setDesigns(known);
      return undefined;
    }
    let live = true;
    loadSlides().then(breath).then(
      () => {
        if (!live) return;
        if (known === null) {
          const cards = new Map(themeCards().map((card) => [card.name, card]));
          known = builtInThemes().map((name) => ({ name, card: cards.get(name) }));
        }
        setDesigns(known);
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
function make(key: string, start: () => DeckEngine, wanted: () => boolean): Promise<Deck | null> {
  const next = last.then(async () => {
    await loadSlides();
    await breath();
    const kept = made.get(key);
    if (kept !== undefined || !wanted()) return kept ?? null;
    let deck: Deck | null = null;
    try {
      const engine = start();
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

/** The deck `start` makes, kept under `key`, once it is wanted; null until it is made. */
function useMade(key: string, start: () => DeckEngine, wanted: boolean): Deck | null {
  const [deck, setDeck] = useState<Deck | null>(() => made.get(key) ?? null);
  // The key says all that `start` makes the deck of: a new function with the same key is the same deck.
  const latest = useRef(start);
  useEffect(() => {
    latest.current = start;
  });
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    make(key, () => latest.current(), () => live).then(
      (now) => live && now && setDeck(now),
      // The card keeps its name.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [key, wanted]);
  return deck;
}

/** The deck of a design at this size, with its example slides or those of a talk for `purpose`, once it is wanted; null until it is made. */
export function useDesignDeck(name: string, { w, h }: { w: number; h: number }, wanted: boolean, purpose?: string): Deck | null {
  return useMade(`${name}|${w}x${h}|${purpose ?? ""}`, () => DeckEngine.create(SAMPLE_TITLE, name, 1, { size: { w, h }, examples: true, ...(purpose ? { purpose } : {}) }), wanted);
}

/** A blank deck as it opens: one slide with nothing written on it. */
export function useBlankDeck(name: string, wanted: boolean): Deck | null {
  const start = () => {
    const engine = DeckEngine.create(UNTITLED, name, 1);
    leaveTitleEmpty(engine);
    return engine;
  };
  return useMade(`${name}|blank`, start, wanted);
}
