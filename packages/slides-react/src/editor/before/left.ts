// The findings a person chose to leave as they are, kept for each deck in this browser and nowhere else: not in the deck, which others
// open too. Storage that is missing or full only means that they are listed again next time.

import { isStringList, readStored, writeStored } from "../chrome/storage.ts";

const keyFor = (deckId: string): string => `before-left:${deckId}`;

export const readLeft = (deckId: string): ReadonlySet<string> => new Set(readStored(keyFor(deckId), [], isStringList));

export const writeLeft = (deckId: string, left: ReadonlySet<string>): void => writeStored(keyFor(deckId), [...left]);
