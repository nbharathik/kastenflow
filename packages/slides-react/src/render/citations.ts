// The citations of a deck: which slides hold one, and the numbers the deck gives the works it cites.

import { type Deck, type Element, citationOrder } from "@kasten-slides/wasm";

/** Whether a citation is among these elements, in groups too. */
export const holdsCitation = (elements: readonly Element[]): boolean => elements.some((element) => element.type === "citation" || (element.type === "group" && holdsCitation(element.children)));

/** The works the deck cites in the order of their numbers; undefined where the engine cannot say (it is not loaded), and then a citation numbers its own. */
export function citedOrder(deck: Deck): readonly string[] | undefined {
  try {
    return citationOrder(deck);
  } catch {
    return undefined;
  }
}
