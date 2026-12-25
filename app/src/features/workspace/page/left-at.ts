// Where pages were left: how far down, and the caret. Back, Forward, a tab
// shown again and a closed tab that is reopened go on there; a page opened
// anew (by a link, from the sidebar) starts at its top. The last ones are kept
// with the vault's window (vault-window.ts), so that the tabs of a window
// that is started again show their pages where they were.

import { nowAt, placeKey } from "../drafts";
import { keep, kept, openRecord } from "../vault-window";
import { keepPlaceOf } from "../worked";
import type { PageView } from "./open-page";
import type { PageSession } from "./page-session";

/** By tab and page. */
let inTabs = new Map<string, PageView>();
const MOST = 300;
/** Those kept over a restart. */
const MOST_KEPT = 60;
/** The vault that `inTabs` is about. */
let vault: string | null = null;

const keyOf = (tab: string, path: string) => `${tab}|${placeKey(path)}`;

const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function readKept(): [string, PageView][] {
  const saved = kept()?.pagesLeft;
  if (typeof saved !== "object" || saved === null) return [];
  return Object.keys(saved).flatMap((key): [string, PageView][] => {
    const view = (saved as Record<string, unknown>)[key];
    if (!Array.isArray(view) || !num(view[0])) return [];
    return [[key, { scroll: view[0], ...(num(view[1]) ? { into: view[1] } : {}), caret: num(view[2]) ? view[2] : null, focused: false }]];
  });
}

/** Another vault has pages of its own, under the same paths perhaps. Its tabs have names of their own, so what is known stays. */
function sameVault(): void {
  const now = openRecord();
  if (now === vault) return;
  vault = now;
  if (now !== null) inTabs = new Map([...readKept(), ...inTabs]);
}

/** The same key by where its page is now: a draft's own name is gone after a restart. */
const lasting = (key: string) => key.slice(0, key.indexOf("|") + 1) + nowAt(key.slice(key.indexOf("|") + 1));

function write(): void {
  if (vault === null || openRecord() !== vault) return;
  const last = [...inTabs].slice(-MOST_KEPT);
  keep({ pagesLeft: Object.fromEntries(last.map(([key, { scroll, into, caret }]) => [lasting(key), [Math.round(scroll), into === undefined ? null : Math.round(into), caret]])) });
}

/** The page of `session` is left, or put away with its tab; `tab` is null for a page outside the tabs (a peek, a card). */
export function leave(session: PageSession, tab: string | null, view: PageView): void {
  const { caret, scroll, into, heading, line } = view;
  keepPlaceOf(session.path, { caret, scroll, ...(into === undefined ? {} : { into }), heading: heading ?? null, line: line ?? null });
  if (tab === null) return;
  sameVault();
  const key = keyOf(tab, session.path);
  inTabs.delete(key);
  inTabs.set(key, view);
  if (inTabs.size > MOST) inTabs.delete(inTabs.keys().next().value!);
  write();
}

/** Where the page at `path` was left in `tab`. */
export function leftAt(tab: string | null, path: string): PageView | null {
  if (tab === null) return null;
  sameVault();
  return inTabs.get(keyOf(tab, path)) ?? null;
}

/** The page is opened anew in `tab`: it starts at its top. */
export function startAnew(tab: string, path: string): void {
  sameVault();
  if (inTabs.delete(keyOf(tab, path))) write();
}

/** Follows pages that moved, by path. */
export function followLeft(moves: ReadonlyMap<string, string>): void {
  sameVault();
  let moved = false;
  for (const [key, view] of [...inTabs]) {
    const bar = key.indexOf("|");
    const to = moves.get(key.slice(bar + 1));
    if (to === undefined) continue;
    inTabs.delete(key);
    inTabs.set(keyOf(key.slice(0, bar), to), view);
    moved = true;
  }
  if (moved) write();
}

/** For tests: as after a restart, only what was kept is known. */
export function startAgain(): void {
  inTabs = new Map();
  vault = null;
}
