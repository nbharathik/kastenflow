// What a host gives the editor to look at the other decks it keeps: to bring layouts in from one of them, or to use a slide of one again. Kasten lists the `.deck`
// files of the vault; a host without any (the standalone page) leaves `decks` out and the editor offers neither.

export interface DeckInfo {
  /** What the host calls it: a vault path in Kasten. Handed back to `read`. */
  id: string;
  /** What people call it. */
  title: string;
  /** How many slides it holds. */
  slides: number;
  /** When it was changed last, in milliseconds since 1970. The deck changed last is shown first, and one that was read is read again only when this moved. */
  modified?: number;
}

export interface DecksHost {
  /** The decks the host keeps, by title. The deck being edited may be among them; the dialog leaves it out. */
  list(): Promise<DeckInfo[]>;
  /** A deck as the text of a `.deck` file. */
  read(id: string): Promise<string>;
}
