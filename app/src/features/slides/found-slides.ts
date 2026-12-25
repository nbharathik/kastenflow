// What the Slides page hands to the list of single slides whose words fit (find/FoundSlides.tsx), which stands under the decks found by name.

/** One slide of a deck in the vault. */
export interface FoundSlide {
  /** The deck's path. */
  deck: string;
  /** The slide's id in it. */
  slide: string;
  title: string;
  deckTitle: string;
  /** Which one it is, from 1, and how many the deck has. */
  number: number;
  of: number;
}

export interface FoundSlidesProps {
  /** The words typed, never empty. */
  query: string;
  /** Only in the decks of this project; left out for all of them. */
  project?: string;
  /** The slides somebody chose. */
  onPick?(slides: readonly FoundSlide[]): void;
}
