// A citation is written from the bibliography of the page it is drawn in, which the host gave to the window the deck is open in. The
// presenter's window has none, so the show sends it each citation as the words it is drawn with: the two then read the same.

import { type Deck, type Element, type Slide, expandComposite } from "@kasten-slides/wasm";

import { citedOrder, holdsCitation } from "../render/citations.ts";

/** The deck with each citation as the group it is drawn as, under the same id; the deck itself when it cites nothing. */
export function withCitationsWritten(deck: Deck): Deck {
  if (!deck.slides.some((slide) => holdsCitation(slide.elements))) return deck;
  const order = citedOrder(deck);
  const write = (elements: readonly Element[], slide: Slide): Element[] =>
    elements.map((element) => {
      if (element.type === "group") return holdsCitation(element.children) ? { ...element, children: write(element.children, slide) } : element;
      if (element.type !== "citation") return element;
      try {
        return expandComposite(deck.theme, slide.layout, element, order) ?? element;
      } catch {
        // One that cannot be written travels as it is: the other window draws what it can of it.
        return element;
      }
    });
  return { ...deck, slides: deck.slides.map((slide) => (holdsCitation(slide.elements) ? { ...slide, elements: write(slide.elements, slide) } : slide)) };
}
