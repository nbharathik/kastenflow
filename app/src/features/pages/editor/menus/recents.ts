// What the slash menu remembers: the last few blocks picked, listed first when
// the menu opens, as Notion does, and how often each was picked, which puts it
// a little higher among equal matches. Kept in memory and, where the browser
// allows, in local storage so they survive a restart; losing them is harmless.

import type { Choice } from "./catalog";

const RECENT_KEY = "kasten.slash.recent";
const USED_KEY = "kasten.slash.used";
const LIMIT = 4;
/** Once a choice was picked this often, every count is halved: habits change. */
const MANY = 64;

let recent: string[] | null = null;
let used: Record<string, number> | null = null;

function stored(key: string): unknown {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(key) ?? "null");
  } catch {
    // No storage, or it holds something else: start with none.
    return null;
  }
}

function save(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked or full: the memory copy still works.
  }
}

function lastOnes(): string[] {
  if (recent) return recent;
  const list = stored(RECENT_KEY);
  return (recent = Array.isArray(list) ? list.filter((k): k is string => typeof k === "string").slice(0, LIMIT) : []);
}

function counts(): Record<string, number> {
  if (used) return used;
  const held = stored(USED_KEY);
  const pairs = held && typeof held === "object" ? Object.entries(held).filter((pair): pair is [string, number] => Number.isFinite(pair[1]) && Number(pair[1]) > 0) : [];
  return (used = Object.fromEntries(pairs));
}

/** Notes that the choice with this key was picked. */
export function rememberChoice(key: string): void {
  recent = [key, ...lastOnes().filter((k) => k !== key)].slice(0, LIMIT);
  save(RECENT_KEY, recent);
  const next = { ...counts(), [key]: (counts()[key] ?? 0) + 1 };
  used = next[key]! < MANY ? next : Object.fromEntries(Object.entries(next).flatMap(([k, n]) => (n > 1 ? [[k, Math.floor(n / 2)]] : [])));
  save(USED_KEY, used);
}

/** Colours and the template gallery are not worth repeating: they come and go without saying what the page is made of. */
const repeatable = (choice: Choice): boolean => choice.action.type !== "color" && choice.action.type !== "template";

/** Notes that `choice` was picked in the menu, unless it is one that is not listed under Recent (so it does not push the blocks out of the few places). */
export function rememberPick(choice: Choice): void {
  if (repeatable(choice)) rememberChoice(choice.key);
}

/** The recent picks that `choices` still offers, newest first. */
export function recentChoices(choices: readonly Choice[]): Choice[] {
  return lastOnes()
    .map((key) => choices.find((c) => c.key === key && repeatable(c)))
    .filter((c): c is Choice => c !== undefined);
}

/** How much of a habit a choice is, from 0 to 3. In coarse steps, so that one pick more or less does not reorder the menu. */
export function habit(choice: Choice): number {
  const times = counts()[choice.key] ?? 0;
  return times < 3 ? 0 : times < 8 ? 1 : times < 24 ? 2 : 3;
}

/** Forgets every pick. */
export function resetRecents(): void {
  recent = [];
  used = {};
  save(RECENT_KEY, recent);
  save(USED_KEY, used);
}
