// What a vault with decks gets ready in idle time, so that the first deck opens as quickly as the second: the list of decks, the
// editor, the engine, and what the engine sets up at its first code block. A vault without decks loads none of it.

import { readyLazy } from "../../lib/ready-lazy";
import { loadDeck } from "./LazyDeck";
import { useDecks } from "./store";

export const { View: SlidesHome, load: loadSlidesHome } = readyLazy(() => import("./SlidesHome").then((m) => m.SlidesHome));

/** One at a time, each in an idle spell of its own. */
export const DECK_PARTS: readonly (() => Promise<unknown>)[] = [
  loadSlidesHome,
  loadDeck,
  () => import("@kasten-slides/wasm").then((engine) => engine.loadSlides()),
  () => Promise.all([import("@kasten-slides/react"), import("@kasten-slides/wasm")]).then(([editor, engine]) => engine.slidesLoaded() && editor.warmUpWhenIdle()),
];

/** Runs `then` once the vault is known to have a deck: now, or when it gets its first. Returns how to stop waiting. */
export function whenDecks(then: () => void): () => void {
  if (useDecks.getState().list.length > 0) {
    then();
    return () => {};
  }
  const stop = useDecks.subscribe((state) => {
    if (state.list.length === 0) return;
    stop();
    then();
  });
  return stop;
}
