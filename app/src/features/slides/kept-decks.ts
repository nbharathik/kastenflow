// The decks of the page as they were last time, for its first frame (lib/kept-list.ts).

import type { KeptListOptions } from "../../lib/kept-list";
import type { DeckInfo } from "../../lib/vault/types";

const text = (value: unknown): value is string => typeof value === "string";
const count = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A deck's line in the list, or null when it is not one. */
export function readDeckInfo(value: unknown): DeckInfo | null {
  if (typeof value !== "object" || value === null) return null;
  const { path, title, project, slides, modified, size, problem } = value as Record<string, unknown>;
  if (!text(path) || !text(title) || !count(slides) || !count(modified) || !count(size)) return null;
  return { path, title, project: text(project) ? project : null, slides, modified, size, problem: text(problem) ? problem : null };
}

/** With the open vault, all that `useKeptList` needs for the decks: `useKeptList(live, { ...KEPT_DECKS, vault })`. */
export const KEPT_DECKS: Omit<KeptListOptions<DeckInfo>, "vault"> = { name: "decks", idOf: (deck) => deck.path, read: readDeckInfo };
