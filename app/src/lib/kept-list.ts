// A page of a list is there in its first frame: it shows what it showed last
// time, and is brought up to date in place once the vault has answered. What
// is kept are the facts of a list (names, counts, days), never what somebody
// wrote, in this browser's storage: for each vault on its own, the first rows
// of it only, and for the vaults opened last. Losing it is no loss.

import { useEffect, useMemo, useState } from "react";

import { whenIdle } from "./idle";

const PREFIX = "kasten.list:";
/** Rows kept: more than a first screen holds. */
const MOST_ROWS = 60;
/** The longest a list may be, written out: this is no place for large things. */
const MOST_CHARS = 40_000;
/** Vaults a list is kept for; the one written longest ago goes first. */
const MOST_VAULTS = 6;

export interface KeptListOptions<T> {
  /** Which list it is: "decks". One name for one shape of rows; another shape takes another name. */
  name: string;
  /** The open vault, by its folder; null while none is open: then nothing is kept or shown. */
  vault: string | null;
  idOf(item: T): string;
  /** A row from what was kept, or null when it is not one: an earlier version may have written it. */
  read(value: unknown): T | null;
}

export interface KeptList<T> {
  /** What there is to show: the list, or until it is read what was shown last time. An item that says the same as before is the same object. */
  items: readonly T[];
  /** How many there are in all, which may be more than were kept. */
  total: number;
  /** "none": nothing is known yet. "kept": from last time. "live": the list as it is. */
  state: "none" | "kept" | "live";
}

const keyOf = (name: string, vault: string) => `${PREFIX}${name}:${vault}`;

/** What was kept of a list for this vault, or null when there is nothing that can be read. */
export function readKeptList<T>({ name, vault, read }: Pick<KeptListOptions<T>, "name" | "vault" | "read">): { items: T[]; total: number } | null {
  if (vault === null) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(keyOf(name, vault)) ?? "null") as { rows?: unknown; total?: unknown } | null;
    if (!saved || !Array.isArray(saved.rows)) return null;
    const items = saved.rows.flatMap((row) => read(row) ?? []);
    const lost = saved.rows.length - items.length;
    return { items, total: typeof saved.total === "number" ? Math.max(items.length, saved.total - lost) : items.length };
  } catch {
    return null;
  }
}

/** Lets go of the lists of vaults not opened for long. */
function forgetOldest(name: string): void {
  const at = (key: string) => {
    try {
      return Number((JSON.parse(localStorage.getItem(key) ?? "null") as { at?: unknown } | null)?.at) || 0;
    } catch {
      return 0;
    }
  };
  const keys = Object.keys(localStorage).filter((key) => key.startsWith(keyOf(name, "")));
  if (keys.length <= MOST_VAULTS) return;
  const byAge = keys.map((key) => ({ key, at: at(key) })).sort((a, b) => a.at - b.at);
  for (const { key } of byAge.slice(0, keys.length - MOST_VAULTS)) localStorage.removeItem(key);
}

/** Keeps the first rows of the list, in the order given: the one they are shown in. */
export function writeKeptList<T>(name: string, vault: string, items: readonly T[], total = items.length): void {
  try {
    const rows: string[] = [];
    let room = MOST_CHARS;
    for (const item of items.slice(0, MOST_ROWS)) {
      const row = JSON.stringify(item);
      room -= row.length + 1;
      if (room < 0) break;
      rows.push(row);
    }
    const key = keyOf(name, vault);
    const known = localStorage.getItem(key) !== null;
    localStorage.setItem(key, `{"at":${Date.now()},"total":${total},"rows":[${rows.join(",")}]}`);
    if (!known) forgetOldest(name);
  } catch {
    // Storage is full or off: the page then begins with its wait, as the first time.
  }
}

/** `next`, with each item that says the same as in `before` taken from there; `before` itself when nothing changed. */
export function keepItems<T>(before: readonly T[], next: readonly T[], idOf: (item: T) => string): readonly T[] {
  const known = new Map(before.map((item) => [idOf(item), item]));
  const items = next.map((item) => {
    const old = known.get(idOf(item));
    return old !== undefined && (old === item || JSON.stringify(old) === JSON.stringify(item)) ? old : item;
  });
  return items.length === before.length && items.every((item, i) => item === before[i]) ? before : items;
}

interface Held<T> extends KeptList<T> {
  vault: string | null;
  /** The list these rows were taken from. */
  from: readonly T[] | null;
  /** The list of the vault before, which is not this one's. */
  former: readonly T[] | null;
}

/**
 * The rows of a page from its first frame on. `live` is the list as it was read, in the order it is shown in, or null until then; it is
 * the whole list, not what a filter leaves of it. A list that stays the very same array as the vault changes is still the vault's before, and
 * waits for the next one; a page that opens after the change gives null until its list was read for the vault it is in. Take one reader and one `idOf` for good (from outside the component).
 */
export function useKeptList<T>(live: readonly T[] | null, { name, vault, idOf, read }: KeptListOptions<T>): KeptList<T> {
  const start = (list: readonly T[] | null, former: readonly T[] | null): Held<T> => {
    const kept = list === null ? readKeptList({ name, vault, read }) : null;
    return { items: list ?? kept?.items ?? [], total: list?.length ?? kept?.total ?? 0, state: list ? "live" : kept ? "kept" : "none", vault, from: list, former };
  };
  const [held, setHeld] = useState(() => start(live, null));
  let now = held;
  // Another vault's rows are never shown, not for one frame.
  if (held.vault !== vault) now = live === held.from ? start(null, live) : start(live, null);
  else if (live !== null && live !== held.from && live !== held.former) {
    now = { items: keepItems(held.items, live, idOf), total: live.length, state: "live", vault, from: live, former: null };
  }
  if (now !== held) setHeld(now);

  const { items, total, state } = now;
  useEffect(() => {
    if (state !== "live" || vault === null) return;
    let written = false;
    const write = () => {
      if (written) return;
      written = true;
      writeKeptList(name, vault, items);
    };
    const drop = whenIdle(write);
    // The page may close before the window has a quiet moment.
    window.addEventListener("pagehide", write);
    return () => {
      drop();
      window.removeEventListener("pagehide", write);
      write();
    };
  }, [state, vault, name, items]);
  return useMemo(() => ({ items, total, state }), [items, total, state]);
}
