// One slide of one deck, as the finder, what is kept and copying name it.

export interface SlideRef {
  /** The deck's vault path. */
  deck: string;
  /** The slide's id, which stays when slides move. */
  slide: string;
  title: string;
  deckTitle: string;
  /** Its place in the deck, from 1. */
  number: number;
  /** How many slides the deck has. */
  of: number;
}
