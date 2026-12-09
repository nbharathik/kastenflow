// Typing not yet written to the vault, kept in this computer's browser
// storage until it is: a crash, a killed app or a save that keeps failing
// then loses nothing, and opening the page again puts the typing back.
// Only the desktop app keeps it; the browser preview starts fresh anyway.

import { fileRoot } from "../../../lib/vault/file-url";
import type { NoteFile } from "../../../lib/vault/types";

const PREFIX = "kasten.unsaved:";
/** Writes to storage wait this long, so typing doesn't write on every key. */
const DELAY_MS = 300;
/** A body this long is serialized and stored at a slower pace, when the window is idle: it is megabytes of work on the main thread. */
const LARGE_CHARS = 200_000;
const LARGE_DELAY_MS = 2_000;
/** Typing kept longer than this without its page being opened goes. */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;

export interface Unsaved {
  body: string;
  /** The hash of the version the typing was done on. */
  base: string;
  /** The note's id, so typing only ever goes back into the same note. */
  id: string | null;
  at: number;
}

const waiting = new Map<string, Unsaved | null>();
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

/** Keeps the typing waiting for `path`, or forgets it with null. */
export function keepUnsaved(path: string, unsaved: Unsaved | null): void {
  waiting.set(key(path), unsaved);
  if (unsaved === null) forgetSpelled(path);
  if (timer) return;
  const large = unsaved !== null && unsaved.body.length > LARGE_CHARS;
  timer = setTimeout(() => {
    timer = null;
    const idle = (globalThis as { requestIdleCallback?: (run: () => void, options?: { timeout: number }) => void }).requestIdleCallback;
    if (large && idle) idle(() => writeUnsavedNow(), { timeout: LARGE_DELAY_MS });
    else writeUnsavedNow();
  }, large ? LARGE_DELAY_MS : DELAY_MS);
}

const quota = (err: unknown) => err instanceof DOMException && (err.name === "QuotaExceededError" || err.code === 22 || err.name === "NS_ERROR_DOM_QUOTA_REACHED");

/** Puts what is waiting into storage now, as the window closes or hides. */
export function writeUnsavedNow(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  for (const [at, unsaved] of waiting) {
    try {
      if (unsaved) store(at, JSON.stringify(unsaved));
      else localStorage.removeItem(at);
    } catch {
      // Storage full or blocked: the save to the vault still runs.
    }
  }
  waiting.clear();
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

/** Removes the drafts kept for longer than they are offered, in any shape of key; returns how many. Reads the end of
 * each (where its time is written) and does not parse them: a draft can be megabytes. */
export function sweepUnsaved(now = Date.now()): number {
  let removed = 0;
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const at = localStorage.key(i);
      if (!at?.startsWith(PREFIX) || waiting.has(at)) continue;
      const time = /"at":(\d{9,})\}\s*$/.exec((localStorage.getItem(at) ?? "").slice(-64))?.[1];
      if (time !== undefined && now - Number(time) > KEEP_MS) stale.push(at);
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
  if (now - found.at > KEEP_MS) {
    localStorage.removeItem(at);
    return null;
  }
  return { body: found.body, base: found.base, id: typeof found.id === "string" ? found.id : null, at: found.at };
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

/** Removes the draft kept under the path alone, after it was taken in or found to say what the note says. */
export function forgetLegacy(path: string): void {
  try {
    localStorage.removeItem(legacyKey(path));
  } catch {
    // Storage blocked.
  }
}

/** Removes the keys a draft for `path` was kept under in an earlier spelling of the vault's folder, once the draft is kept under the current one. */
export function forgetSpelled(path: string): void {
  try {
    if (spelledKey(path) !== key(path)) localStorage.removeItem(spelledKey(path));
  } catch {
    // Storage blocked.
  }
}

/** What to do with typing kept for a note as it opens: put it back when it
 * was typed on this version, or on an earlier version of this same note
 * (its save then joins the two or keeps a copy); forget it when the note
 * already says it; else leave it, since it may be another vault's. */
export function toRestore(unsaved: Unsaved | null, note: NoteFile, body: string): "restore" | "forget" | "leave" {
  if (!unsaved) return "leave";
  if (unsaved.body === body) return "forget";
  if (unsaved.base === note.hash) return "restore";
  if (unsaved.id !== null && unsaved.id === note.meta.id) return "restore";
  return "leave";
}
