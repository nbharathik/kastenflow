// Typing not yet written to the vault, kept in this computer's browser
// storage until it is: a crash, a killed app or a save that keeps failing
// then loses nothing. Opening the page again puts the typing back, and the
// next start says what is still here (kept-words.ts), so nothing waits unseen
// and nothing goes before the person was shown it. Only the desktop app keeps
// it; the browser preview starts fresh anyway.

import { fileRoot } from "../../../lib/vault/file-url";
import type { NoteFile } from "../../../lib/vault/types";
import type { DraftSpec } from "../drafts";

const PREFIX = "kasten.unsaved:";
/** Writes to storage wait this long, so typing doesn't write on every key. */
const DELAY_MS = 300;
/** A body this long is serialized and stored at a slower pace, when the window is idle: it is megabytes of work on the main thread. */
const LARGE_CHARS = 200_000;
const LARGE_DELAY_MS = 2_000;
/** How long typing is kept once the person was shown that it is here. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export interface Unsaved {
  body: string;
  /** The hash of the version the typing was done on. */
  base: string;
  /** The note's id, so typing only ever goes back into the same note. */
  id: string | null;
  /** What the person calls the page or file, to name it by later. */
  title?: string;
  /** A new title that was typed and is not saved either. */
  retitled?: string;
  /** What the page was going to be, for one that was never made. */
  draft?: DraftSpec;
  /** These are words to copy, not the text of the file: a whiteboard's, or a page's that the editor could not turn into Markdown. */
  words?: boolean;
  at: number;
  /** When the person was first shown that it was left. Last in what is stored, where the sweep looks for it. */
  seen?: number;
}

const waiting = new Map<string, Unsaved | null>();
/** What was kept since the app started: an editor still has it, and saves it when it can. */
const inHand = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

/** The vault's folder as a key: on Windows the same folder is written with either slash, in any case, and with
 * or without a closing slash, so those are one vault. */
function vaultKey(root: string | null): string {
  if (!root) return "";
  return /^(?:[a-z]:[\\/]|\\\\)/i.test(root) ? root.replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase() : root;
}

// Kept under the vault and the note: the same relative path in another vault is
// another draft.
const key = (path: string) => `${PREFIX}${vaultKey(fileRoot())}\u0000${path}`;
/** The key 1.2.5 used before the folder was written one way: still read, so a draft kept under it is not lost. */
const spelledKey = (path: string) => `${PREFIX}${fileRoot() ?? ""}\u0000${path}`;
/** Before 1.2.5 a draft was kept under its path alone, whatever the vault. */
const legacyKey = (path: string) => `${PREFIX}${path}`;

/** Ends the path in the key of words that were set aside. */
const ASIDE = "\u0001";

/** The path a stored key is about, when it is in this vault or in none (`legacyKey`). */
function pathOf(at: string): string | null {
  if (!at.startsWith(PREFIX)) return null;
  const rest = at.slice(PREFIX.length).split(ASIDE)[0]!;
  const cut = rest.indexOf("\u0000");
  if (cut < 0) return rest;
  return vaultKey(rest.slice(0, cut)) === vaultKey(fileRoot()) ? rest.slice(cut + 1) : null;
}

/** When this run started: tells what it keeps beside other words from what an earlier run did. */
let run = Date.now();
/** How many are kept beside the typing of each path. */
const beside = new Map<string, number>();

/** Keeps what else is typed in the same file and cannot be joined with that: another pane shows it, and both changed the same words.
 * Each is a line of its own in what was left, should the app end now. */
export function keepBeside(path: string, others: readonly Unsaved[]): void {
  const last = beside.get(key(path)) ?? 0;
  for (let i = 0; i < Math.max(last, others.length); i++) {
    const at = `${key(path)}${ASIDE}${run}.${i}`;
    waiting.set(at, others[i] ?? null);
    if (others[i]) inHand.add(at);
    else inHand.delete(at);
  }
  beside.set(key(path), others.length);
}

/** Keeps the typing waiting for `path`, or forgets it with null. */
export function keepUnsaved(path: string, unsaved: Unsaved | null): void {
  waiting.set(key(path), unsaved);
  if (unsaved === null) {
    inHand.delete(key(path));
    forgetSpelled(path);
  } else inHand.add(key(path));
  if (timer) return;
  const large = unsaved !== null && unsaved.body.length > LARGE_CHARS;
  timer = setTimeout(() => {
    timer = null;
    const idle = (globalThis as { requestIdleCallback?: (run: () => void, options?: { timeout: number }) => void }).requestIdleCallback;
    if (large && idle) idle(() => writeUnsavedNow(), { timeout: LARGE_DELAY_MS });
    else writeUnsavedNow();
  }, large ? LARGE_DELAY_MS : DELAY_MS);
}

/** Sets words for `path` aside: among what was left (`leftUnsaved`), where what is typed in that file next does not take their place.
 * Answers false when there was no room, and they are where they were. */
export function setAside(path: string, unsaved: Unsaved): boolean {
  try {
    store(`${key(path)}${ASIDE}${unsaved.at}`, JSON.stringify(unsaved));
  } catch {
    return false;
  }
  keepUnsaved(path, null);
  writeUnsavedNow();
  return true;
}

/** Keeps the words of what has an editor of its own. What an earlier run left there goes aside first: nobody has looked at it yet. */
export function keepWords(path: string, words: Unsaved): void {
  const before = inHand.has(key(path)) ? null : unsavedFor(path);
  if (before) setAside(path, before);
  keepUnsaved(path, words);
}

const quota = (err: unknown) => err instanceof DOMException && (err.name === "QuotaExceededError" || err.code === 22 || err.name === "NS_ERROR_DOM_QUOTA_REACHED");

/** When the words this window stored or read under each key were typed. */
const known = new Map<string, number>();

/** Whether what is stored was typed in another window since this one looked: it goes when that window has saved it. */
function anothers(at: string): boolean {
  const typed = /"at":(\d+)(?:,"seen":\d+)?\}\s*$/.exec((localStorage.getItem(at) ?? "").slice(-96))?.[1];
  return typed !== undefined && known.get(at) !== Number(typed);
}

/** Puts what is waiting into storage now, as the window closes or hides. Answers whether all of it is there: storage can be full or blocked. */
export function writeUnsavedNow(): boolean {
  if (timer) clearTimeout(timer);
  timer = null;
  let all = true;
  for (const [at, unsaved] of waiting) {
    try {
      if (unsaved) {
        store(at, JSON.stringify({ ...unsaved, at: unsaved.at }));
        known.set(at, unsaved.at);
      } else if (!anothers(at)) localStorage.removeItem(at);
    } catch {
      // The save to the vault still runs.
      if (unsaved) all = false;
    }
  }
  waiting.clear();
  return all;
}

/** Stores one draft; when storage is full, the drafts that have expired go and it is tried once more. */
function store(at: string, text: string): void {
  try {
    localStorage.setItem(at, text);
  } catch (err) {
    if (!quota(err) || sweepUnsaved() === 0) throw err;
    localStorage.setItem(at, text);
  }
}

/** Removes the drafts that the person was shown a month ago, in any shape of key; returns how many. One that was never shown
 * stays however old it is. Reads the end of each (where that time is written) and does not parse them: a draft can be megabytes. */
export function sweepUnsaved(now = Date.now()): number {
  let removed = 0;
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const at = localStorage.key(i);
      if (!at?.startsWith(PREFIX) || waiting.has(at)) continue;
      const seen = /"seen":(\d{9,})\}\s*$/.exec((localStorage.getItem(at) ?? "").slice(-64))?.[1];
      if (seen !== undefined && now - Number(seen) > KEEP_MS) stale.push(at);
    }
    for (const at of stale) {
      localStorage.removeItem(at);
      removed++;
    }
  } catch {
    // Storage blocked: nothing to sweep.
  }
  return removed;
}

let swept = false;

/** Reads one stored draft; null when there is none, it is not a draft, or it has expired (then it goes). */
function read(at: string, now: number): Unsaved | null {
  const raw = localStorage.getItem(at);
  if (!raw) return null;
  const found = JSON.parse(raw) as Partial<Unsaved>;
  if (typeof found.body !== "string" || typeof found.base !== "string" || typeof found.at !== "number") return null;
  if (typeof found.seen === "number" && now - found.seen > KEEP_MS) {
    localStorage.removeItem(at);
    return null;
  }
  known.set(at, found.at);
  const { seen, title, retitled, draft, words } = found;
  return {
    body: found.body,
    base: found.base,
    id: typeof found.id === "string" ? found.id : null,
    ...(typeof title === "string" ? { title } : {}),
    ...(typeof retitled === "string" ? { retitled } : {}),
    ...(typeof draft === "object" && draft ? { draft } : {}),
    ...(words === true ? { words } : {}),
    at: found.at,
    ...(typeof seen === "number" ? { seen } : {}),
  };
}

/** The typing kept for `path`, if any. */
export function unsavedFor(path: string, now = Date.now()): Unsaved | null {
  // Old drafts that were never opened again are cleared a few seconds after the first page opens, not as it opens.
  if (!swept) {
    swept = true;
    setTimeout(() => void sweepUnsaved(), 5_000);
  }
  const at = key(path);
  if (waiting.has(at)) return waiting.get(at) ?? null;
  try {
    return read(at, now) ?? (spelledKey(path) === at ? null : read(spelledKey(path), now));
  } catch {
    return null;
  }
}

/** Typing kept before 1.2.5 under the path alone, which names no vault: for the note it is offered to,
 * only when its id is the note's own (the caller checks), and then once (`forgetLegacy`). */
export function legacyUnsavedFor(path: string, now = Date.now()): Unsaved | null {
  try {
    return read(legacyKey(path), now);
  } catch {
    return null;
  }
}

const remove = (at: string) => {
  try {
    localStorage.removeItem(at);
  } catch {
    // Storage blocked.
  }
};

/** Removes the draft kept under the path alone, after it was taken in or found to say what the note says. */
export const forgetLegacy = (path: string): void => remove(legacyKey(path));

/** Removes the keys a draft for `path` was kept under in an earlier spelling of the vault's folder, once the draft is kept under the current one. */
export function forgetSpelled(path: string): void {
  if (spelledKey(path) !== key(path)) remove(spelledKey(path));
}

/** Typing an earlier run of the app left here: what it is about, and the key it is stored under. */
export interface Left extends Unsaved {
  key: string;
  path: string;
}

function storedKeys(): (string | null)[] {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i));
  } catch {
    // Storage blocked: nothing was kept.
    return [];
  }
}

/** What an earlier run left in this vault and nothing has taken back since, the newest first. */
export function leftUnsaved(now = Date.now()): Left[] {
  const left: Left[] = [];
  for (const at of storedKeys()) {
    const path = at && pathOf(at);
    if (!path || inHand.has(at.includes(ASIDE) ? at : key(path)) || waiting.has(at)) continue;
    try {
      const unsaved = read(at, now);
      if (unsaved) left.push({ ...unsaved, key: at, path });
    } catch {
      // Not one of ours.
    }
  }
  return left.sort((a, b) => b.at - a.at);
}

/** Puts what was left where it was: with the time the person was shown it, or again after it was dropped. */
export function putBackLeft({ key: at, path: _path, ...unsaved }: Left): void {
  try {
    store(at, JSON.stringify(unsaved));
  } catch {
    // Full or blocked. What is stored already stays as it is: not shown, so not swept.
  }
}

/** What is kept for the vault in the folder `from` is kept for the one in `to`, and under `from` too when it `stays`. What `to` has
 * already is not touched. Throws when storage has no room. */
export function carryUnsaved(from: string, to: string, stays: boolean): void {
  for (const at of storedKeys()) {
    if (!at?.startsWith(PREFIX)) continue;
    const cut = at.indexOf("\u0000");
    if (cut < 0 || vaultKey(at.slice(PREFIX.length, cut)) !== vaultKey(from)) continue;
    const there = `${PREFIX}${vaultKey(to)}${at.slice(cut)}`;
    if (there === at || localStorage.getItem(there) !== null) continue;
    localStorage.setItem(there, localStorage.getItem(at)!);
    if (!stays) localStorage.removeItem(at);
  }
}

/** The person was shown these: they are kept for a month more. */
export function shownLeft(left: readonly Left[], now = Date.now()): void {
  for (const one of left) if (one.seen === undefined) putBackLeft({ ...one, seen: now });
}

export const forgetLeft = (left: Left): void => remove(left.key);

/** Whether what is kept for `path` was typed since the app started. */
export const typedNow = (path: string): boolean => inHand.has(key(path));

/** The app starts again, as far as this file knows: nothing is in hand yet. */
export function nextRun(): void {
  inHand.clear();
  beside.clear();
  run = Math.max(Date.now(), run + 1);
}

/** What to do with typing kept for a note as it opens: put it back when it
 * was typed on this version, or on an earlier version of this same note
 * (its save then joins the two or keeps a copy); forget it when the note
 * already says it; else leave it, since it may be another vault's. */
export function toRestore(unsaved: Unsaved | null, note: NoteFile, body: string): "restore" | "forget" | "leave" {
  if (!unsaved) return "leave";
  if (unsaved.body === body && unsaved.retitled === undefined) return "forget";
  if (unsaved.base === note.hash) return "restore";
  if (unsaved.id !== null && unsaved.id === note.meta.id) return "restore";
  return "leave";
}
