// What the editor needs of a host that keeps the saved versions of a deck.

/** What a saved version was, when the host knows: an ordinary change, or one of the steps that have a meaning of their own. */
export type VersionKind = "edit" | "import" | "create" | "restore" | "name";

/** One saved version of the deck's file. */
export interface DeckVersion {
  /** Names the version in the host's own words (a commit in Kasten). */
  id: string;
  /** When it was saved, in milliseconds since 1970. */
  time: number;
  /** Who saved it: a person, or an assistant by its name. */
  author: string;
  /** What the change was, in a few words. */
  summary: string;
  /** An assistant made it (`author` names it). */
  assistant?: boolean;
  /** What the step was; an ordinary change when absent. */
  what?: VersionKind;
  /** The name a person or an assistant gave this version ("Before the committee"). */
  label?: string;
}

export interface DeckHistoryHost {
  /** The saved versions of this deck, newest first. */
  versions(): Promise<DeckVersion[]>;
  /** The text of the deck's file at a version; undefined when the host no longer has it. */
  read(id: string): Promise<string | undefined>;
  /**
   * Makes a version of the deck as it is saved now, for a host that gathers several saves into one: what is about to be replaced is then
   * in the list too. Left out by a host whose every save is a version.
   */
  keep?(): Promise<void>;
  /**
   * Names the deck as it stands now ("Sent to Anna"): a new entry in its history that changes nothing in it. History only grows, so
   * naming again makes another entry. A host that cannot leaves this out, and the dialog does not offer it.
   */
  name?(label: string): Promise<void>;
}
