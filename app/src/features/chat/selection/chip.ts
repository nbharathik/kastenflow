// The chip a selection becomes: "Selection · “first words…” · Page title".

import type { Chip } from "../thread";
import type { SelectionSnapshot } from "./sources";

/** How many characters of the selected words the chip shows. */
const WORDS = 28;

/** The first words of a selection on one line, cut with an ellipsis. */
export function firstWords(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > WORDS ? `${flat.slice(0, WORDS - 1).trimEnd()}…` : flat;
}

/** The chip for a selection. Automatic ones are replaced by the next selection; kept ones ("Add to chat") stay. */
export function selectionChip(snapshot: SelectionSnapshot, kept: boolean): Chip {
  const { source, text, heading, range, title } = snapshot;
  return {
    kind: "selection",
    label: `Selection · “${firstWords(text)}” · ${title}`,
    ref: [],
    origin: kept ? "added" : "auto",
    selection: { source, text: text.trim(), ...(heading ? { heading } : {}), ...(range ? { range } : {}), pinned: kept },
  };
}

/** The chip for the block of the page with the cursor, while nothing is selected. It goes to the model as a passage of the page, like a selection. */
export function blockChip({ source, text, heading }: SelectionSnapshot): Chip {
  return {
    kind: "selection",
    label: `Block · “${firstWords(text)}”`,
    ref: [],
    origin: "auto",
    selection: { source, text: text.trim(), ...(heading ? { heading } : {}), pinned: false },
  };
}

/** The most snippets one chat keeps with "Add to chat". */
export const MAX_KEPT = 5;
