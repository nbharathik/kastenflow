// A deck of the shown slide alone, beside the real one, to see what the engine makes of something before it is put on the slide.

import { type Deck, DeckEngine, type Element, SlidesError } from "@kasten-slides/wasm";

import { useKept } from "../../use-kept.ts";
import type { EditorSession } from "../session/session.ts";
import { emptyDeck } from "./draft.ts";

type Operations = Parameters<DeckEngine["applyBatch"]>[0];

/** What the operations made, and the deck it is in; or what the engine says when it cannot. */
export type Tried = { deck: Deck; element: Element; fault?: undefined } | { fault: string };

/** The engine lasts as long as the window. */
export const useScratch = (session: EditorSession): DeckEngine | null =>
  useKept(
    () => DeckEngine.open(JSON.stringify({ ...emptyDeck(session), slides: [session.slide] })),
    (engine) => engine.dispose(),
    [session],
  );

/** Does the operations, looks at what they made (`made` finds its id in what they answered), and takes them back. */
export function tryOn(engine: DeckEngine, operations: Operations, made: (output: unknown) => string | undefined): Tried {
  try {
    const done = engine.applyBatch(operations);
    const { deck } = engine;
    engine.undo();
    const id = made(done.at(-1)?.output);
    const element = deck.slides[0]?.elements.find((candidate) => candidate.id === id);
    return element ? { deck, element } : { fault: "Nothing was made." };
  } catch (thrown) {
    return { fault: SlidesError.from(thrown).message };
  }
}
