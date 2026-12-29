// Hidden from AI: the choices people made and what they hide (the shapes of
// kasten-core's `HiddenFromAi`, serde camelCase). Only a person makes a
// choice; agents have no tool that reaches it.

import type { DraftRule } from "./draft-rule";
import type { NoteFile } from "./note-types";

export interface HiddenFromAi {
  /** The choices made, by path: a page, a folder (`projects/trip` for a project's page too), a deck or another file. */
  choices: Record<string, boolean>;
  /** Every page, deck, board and diagram that is hidden, by whatever choice. */
  paths: string[];
}

export interface HiddenOps {
  hiddenFromAi(): Promise<HiddenFromAi>;
  /** Hides what is at `path`, shows it, or (null) leaves it to what it is in. Resolves to the page when a page keeps the choice. */
  setHiddenFromAi(path: string, hidden: boolean | null): Promise<NoteFile | null>;
}

/** What a call about a draft does, for each call of `HiddenOps`: a page to hide has to be there. */
export const HIDDEN_RULES = {
  hiddenFromAi: "pass",
  setHiddenFromAi: "make",
} as const satisfies Record<keyof HiddenOps, DraftRule>;
