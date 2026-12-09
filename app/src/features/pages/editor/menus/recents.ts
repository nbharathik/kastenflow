// The slash menu's recent choices: the last few blocks picked are listed first
// when the menu opens, as Notion does. Kept in memory and, where the browser
// allows, in local storage so they survive a restart; losing them is harmless.

import type { Choice } from "./catalog";

const STORAGE_KEY = "kasten.slash.recent";
const LIMIT = 3;

let recent: string[] | null = null;

function load(): string[] {
  if (recent) return recent;
  recent = [];
  try {
    const stored: unknown = JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) ?? "[]");
    if (Array.isArray(stored)) recent = stored.filter((k): k is string => typeof k === "string").slice(0, LIMIT);
  } catch {
    // No storage, or it holds something else: start with none.
  }
  return recent;
}

function save(keys: string[]): void {
  try {
    globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // Storage blocked or full: the memory copy still works.
  }
}

/** Notes that the choice with this key was picked. */
export function rememberChoice(key: string): void {
  recent = [key, ...load().filter((k) => k !== key)].slice(0, LIMIT);
  save(recent);
}

/** Colours and the template gallery are not worth repeating: they come and go without saying what the page is made of. */
const repeatable = (choice: Choice): boolean => choice.action.type !== "color" && choice.action.type !== "template";

/** Notes that `choice` was picked in the menu, unless it is one that is not listed under Recent (so it does not push the blocks out of the few places). */
export function rememberPick(choice: Choice): void {
  if (repeatable(choice)) rememberChoice(choice.key);
}

/** The recent picks that `choices` still offers, newest first. */
export function recentChoices(choices: readonly Choice[]): Choice[] {
  return load()
    .map((key) => choices.find((c) => c.key === key && repeatable(c)))
    .filter((c): c is Choice => c !== undefined);
}

/** Forgets every recent pick. */
export function resetRecents(): void {
  recent = [];
  save([]);
}
