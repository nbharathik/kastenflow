// What a host that keeps many decks does with single slides and with versions of a deck: the editor says which, and the host asks where to,
// copies, and says how to take it back.

import type { ComponentType } from "react";

export interface KeepHost {
  /** Asks which deck these slides of the deck go to, and copies them there. */
  copyTo(slides: readonly string[]): void;
  /** Keeps these slides of the deck for use again. */
  keep(slides: readonly string[]): void;
  /** Lets the person choose among the slides kept, and puts what they choose after the slide `after`. */
  insert(after: string): void;
  /** Asks what to call the deck as it is now, and keeps that version. Left out where the host keeps no versions. */
  version?(): void;
  /** A talk was given with the deck (no rehearsal) and is over: the host may offer to keep this version. `ms` is how long it was up. */
  presented?(ms: number): void;
  /** The versions that were kept by name, drawn by the host at the head of the deck's history. `onDone` closes the history. */
  versions?: ComponentType<{ onDone(): void }>;
}
