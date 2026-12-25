// The slides found for some words, kept up to date in place: what was shown last is there at once, decks that are still being read come in
// after it, and a deck that changes is looked at again. What is on show keeps its place; only what is new goes to the end.

import { startTransition, useEffect, useMemo, useState } from "react";

import type { DeckHits, SlideHas, SlideQuery, SlidesFound, VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { onDeckFiles } from "../events";
import type { SlideRef } from "./slide-ref";

/** Typing rests this long before a search. */
const TYPED_MS = 90;
/** Between two looks while decks are still being read. */
const READING_MS = 40;
/** A deck that is typed in is saved often: its slides are looked for again once it rests. */
const CHANGED_MS = 400;
const KEPT = 12;

const cache = new Map<string, SlidesFound>();

export const refOf = (deck: DeckHits, slide: { id: string; number: number; title: string }): SlideRef => ({ deck: deck.path, slide: slide.id, title: slide.title, deckTitle: deck.title, number: slide.number, of: deck.of });
/** A slide's id in a list. */
export const idOf = (ref: Pick<SlideRef, "deck" | "slide">): string => `${ref.deck}#${ref.slide}`;

/** `next` with what `shown` has too in the places it had there, and the rest after it. */
function inPlace<T>(shown: readonly T[], next: readonly T[], key: (one: T) => string): T[] {
  const places = new Map(shown.map((one, i) => [key(one), i]));
  const placeOf = (one: T) => places.get(key(one)) ?? shown.length;
  return [...next].sort((a, b) => placeOf(a) - placeOf(b));
}

/** The answer to the same question asked again, without moving what is on show. */
export function settled(shown: SlidesFound | undefined, next: SlidesFound): SlidesFound {
  if (!shown) return next;
  const was = new Map(shown.decks.map((deck) => [deck.path, deck]));
  const decks = next.decks.map((deck) => ({ ...deck, slides: inPlace(was.get(deck.path)?.slides ?? [], deck.slides, (slide) => slide.id) }));
  return { ...next, decks: inPlace(shown.decks, decks, (deck) => deck.path) };
}

export interface Found {
  /** What to show: the answer, or while it is worked out the one shown last. Null before the first. */
  found: SlidesFound | null;
  /** It answers an earlier question. */
  old: boolean;
  error: string | null;
  again(): void;
}

/** Asks until every deck is read. `tell` hears each answer; the promise ends when there is no more to come. */
async function askOut(client: VaultClient, ask: SlideQuery, live: () => boolean, tell: (found: SlidesFound) => void): Promise<void> {
  for (;;) {
    const found = await client.searchSlides(ask);
    if (!live()) return;
    tell(found);
    if (found.waiting === 0) return;
    await new Promise((resolve) => setTimeout(resolve, READING_MS));
    if (!live()) return;
  }
}

/** Finds slides; `ask` null looks for nothing. */
export function useFoundSlides(ask: { query: string; project: string | null; has: readonly SlideHas[]; limit: number; except?: string | undefined } | null): Found {
  const client = useWorkspace((s) => s.client);
  const key = ask ? JSON.stringify([client?.label, ask.query.trim(), ask.project, [...ask.has].sort(), ask.limit, ask.except]) : "";
  const [state, setState] = useState<{ key: string; found: SlidesFound | null; error: string | null }>({ key: "", found: null, error: null });
  const [turn, setTurn] = useState(0);
  const wanted = useMemo(() => ask && { query: ask.query.trim(), project: ask.project, has: [...ask.has], limit: ask.limit, ...(ask.except ? { except: ask.except } : {}) }, [key]); // The key says all of it.

  useEffect(() => {
    if (!client || !wanted) return;
    let run = 0;
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = () => {
      const mine = ++run;
      askOut(client, wanted, () => !gone && mine === run, (next) => {
        const found = settled(cache.get(key), next);
        cache.delete(key);
        cache.set(key, found);
        if (cache.size > KEPT) cache.delete(cache.keys().next().value!);
        // Drawn in slices: a screen of cards is no reason to hold up typing.
        startTransition(() => setState({ key, found, error: null }));
      }).catch((error: unknown) => {
        if (!gone && mine === run) setState((now) => ({ ...now, key, error: error instanceof Error ? error.message : String(error) }));
      });
    };
    timer = setTimeout(look, cache.has(key) ? 0 : TYPED_MS);
    const stop = onDeckFiles(() => {
      clearTimeout(timer);
      timer = setTimeout(look, CHANGED_MS);
    });
    return () => {
      gone = true;
      clearTimeout(timer);
      stop();
    };
  }, [client, key, wanted, turn]);

  const kept = cache.get(key);
  const now = state.key === key ? state.found : null;
  return {
    found: ask ? (now ?? kept ?? state.found) : null,
    old: ask !== null && !now && !kept,
    error: state.key === key ? state.error : null,
    again: () => setTurn((n) => n + 1),
  };
}

/** For tests. */
export const resetFound = (): void => cache.clear();
