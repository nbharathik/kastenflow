// The searches run lately, offered again when the box opens empty. They are
// about a vault's notes, so each vault keeps its own (vault-window.ts).

import { names, readSaved } from "../../../saved";
import { keep, keeps, kept, keptSomewhere } from "../../../vault-window";

/** Where all vaults kept them together once. The first vault to ask since then takes them; they stay
 * there for an earlier version of the app, and for the box while no vault is open. */
const SHARED = "kasten.palette.searches";
const KEPT = 5;

const read = (value: unknown): string[] =>
  names(value)
    .filter((q) => q.trim() !== "")
    .slice(0, KEPT);

/** The searches run lately, newest first. */
export function recentSearches(): string[] {
  const own = kept()?.searches;
  if (own !== undefined) return read(own);
  if (keeps() && keptSomewhere("searches")) return [];
  const shared = read(readSaved(SHARED));
  if (keeps() && shared.length > 0) keep({ searches: shared });
  return shared;
}

/** Keeps `query` as the latest search. */
export function keepSearch(query: string): void {
  const q = query.trim();
  if (!q) return;
  const searches = [q, ...recentSearches().filter((k) => k !== q)].slice(0, KEPT);
  if (keeps()) return keep({ searches });
  try {
    localStorage.setItem(SHARED, JSON.stringify(searches));
  } catch {
    // The box opens without them next time.
  }
}
