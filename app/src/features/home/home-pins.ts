// What the person chose to show on Home: pages, whiteboards, decks, PDFs, in
// their own order. A choice about this window, for each vault its own, beside
// the window's record; nothing in the vault says it.

import { create } from "zustand";

import { readSaved } from "../workspace/saved";
import { openRecord } from "../workspace/vault-window";

const KEY = "kasten.home-pins:";
/** The most shown. */
export const MOST_PINS = 12;

interface Pins {
  paths: readonly string[];
  /** The record they are of. */
  of: string | null;
}

export const useHomePins = create<Pins>()(() => ({ paths: [], of: null }));

/** Those of the vault that is open, read once for each. */
export function homePins(): readonly string[] {
  const now = openRecord();
  const { paths, of } = useHomePins.getState();
  if (now === of) return paths;
  const saved = now === null ? null : (readSaved(KEY + now) as { paths?: unknown } | null);
  const next = Array.isArray(saved?.paths) ? [...new Set(saved.paths.filter((p): p is string => typeof p === "string"))] : [];
  useHomePins.setState({ paths: next, of: now });
  return next;
}

function put(paths: readonly string[]): void {
  useHomePins.setState({ paths });
  const { of } = useHomePins.getState();
  if (of === null) return;
  try {
    localStorage.setItem(KEY + of, JSON.stringify({ paths }));
  } catch {
    // Storage is full or off: they last until the window closes.
  }
}

export const isOnHome = (path: string): boolean => homePins().includes(path);

/** Shows `path` on Home, at `at` or last, or takes it away. False when Home has no room for more. */
export function showOnHome(path: string, on: boolean, at = Infinity): boolean {
  const rest = homePins().filter((p) => p !== path);
  if (on && rest.length >= MOST_PINS) return false;
  put(on ? [...rest.slice(0, at), path, ...rest.slice(at)] : rest);
  return true;
}

/** Moves one up or down in the order. */
export function movePin(path: string, by: -1 | 1): void {
  const paths = [...homePins()];
  const at = paths.indexOf(path);
  const to = at + by;
  if (at < 0 || to < 0 || to >= paths.length) return;
  [paths[at], paths[to]] = [paths[to]!, paths[at]!];
  put(paths);
}

/** Follows things that moved, by path. */
export function followPins(moves: ReadonlyMap<string, string>): void {
  const paths = homePins();
  if (paths.some((p) => moves.has(p))) put([...new Set(paths.map((p) => moves.get(p) ?? p))]);
}
