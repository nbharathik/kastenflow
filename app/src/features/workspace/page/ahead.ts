// Pages read before they are opened: the pointer rests on a link or a row
// (ui/usePrefetch.ts), and the note is here by the time of the click. Only
// reading, a few at a time, and only the last ones are kept. A kept note is a
// copy, so whatever may have changed its file drops it: a change on disk
// (status.ts), a call of our own that writes (with-saves.ts), another vault, a
// window that was away. Dropping one too many costs a read; keeping one too
// long would show old text.

import { touch, setCapped } from "../../../lib/lru";
import type { NoteFile, VaultClient } from "../../../lib/vault/types";
import { WAKE_EVENT } from "../../../lib/wake";
import { splitFrontmatter } from "../../pages/markdown/frontmatter";
import { isDraft, nowAt } from "../drafts";
import { openKind } from "../open-kind";
import { useWorkspace } from "../store";
import { noteAt } from "../tree";
import { unsavedNow } from "./open-page";
import { isPagePath } from "../../../lib/vault/note-name";

/** How many notes are kept, and how many characters all of them may have together. */
export const MOST_KEPT = 20;
export const MOST_CHARS = 4_000_000;
/** How many are read at once; the others wait their turn. */
const AT_ONCE = 3;

/** The vault the kept notes are from. */
let from: VaultClient | null = null;
const kept = new Map<string, NoteFile>();
/** Reads asked for and not answered; one that is no longer in here when it answers is thrown away. */
const reading = new Map<string, { done: Promise<void> }>();

let running = 0;
const queue: (() => void)[] = [];

/** Waits for one of the places to read. */
async function place(): Promise<void> {
  if (running < AT_ONCE) running++;
  // The one that finishes hands its place on, so the count stays.
  else await new Promise<void>((go) => queue.push(go));
}

function leavePlace(): void {
  const next = queue.shift();
  if (next) next();
  else running--;
}

/** What is kept belongs to `client`; notes of another vault go. */
function belongTo(client: VaultClient): void {
  if (from === client) return;
  forgetAhead();
  from = client;
}

function keep(path: string, note: NoteFile): void {
  if (note.text.length > MOST_CHARS) return;
  setCapped(kept, path, note, MOST_KEPT);
  let chars = 0;
  for (const one of kept.values()) chars += one.text.length;
  for (const [oldest, one] of kept) {
    if (chars <= MOST_CHARS) break;
    kept.delete(oldest);
    chars -= one.text.length;
  }
}

/** Reads the note at `path` and keeps it for its opening. Drafts and what is no page are left alone. */
export function readAhead(client: VaultClient, path: string): Promise<void> {
  if (isDraft(path) || !isPagePath(path) || openKind(path) !== "page") return Promise.resolve();
  if (takeAhead(client, path)) return Promise.resolve();
  const under = reading.get(path);
  if (under) return under.done;
  const read = { done: Promise.resolve() };
  reading.set(path, read);
  read.done = (async () => {
    await place();
    try {
      // Forgotten while it waited: nothing to read.
      if (reading.get(path) !== read) return;
      const note = await client.read(path);
      // Something may have changed the file since the read was sent.
      if (reading.get(path) !== read) return;
      keep(path, note);
      sortSoon(path, note);
    } catch {
      // Nobody asked for the page yet: opening it reads it again and says what is wrong.
    } finally {
      leavePlace();
      if (reading.get(path) === read) reading.delete(path);
    }
  })();
  return read.done;
}

/** The note at `path` if it was read ahead and nothing says that its file changed since. It stays kept; the caller still compares it with the file. */
export function takeAhead(client: VaultClient, path: string): NoteFile | null {
  belongTo(client);
  const note = kept.get(path);
  if (!note) return null;
  // The list hears of changes too: another time in it than the note was read with is another file.
  const listed = noteAt(useWorkspace.getState().notes, path);
  if (listed && listed.modified !== note.meta.modified) {
    forgetAhead([path]);
    return null;
  }
  // Words for this page that are still on their way to the file: it is about to change.
  if (unsavedNow().some((file) => nowAt(file.path) === path)) return null;
  return touch(kept, path) ?? null;
}

/** Drops what was read of these files (or of everything in them, for folders), or all of it. */
export function forgetAhead(paths?: readonly string[]): void {
  if (!paths) {
    kept.clear();
    reading.clear();
    return;
  }
  if (kept.size === 0 && reading.size === 0) return;
  for (const given of paths) {
    const path = nowAt(given);
    const folder = path.endsWith("/") ? path : `${path}/`;
    for (const held of [kept, reading]) for (const one of [...held.keys()]) if (one === path || one.startsWith(folder)) held.delete(one);
  }
}

type Sort = (body: string) => void | Promise<void>;
let sort: Sort | null = null;

/** Sets what sorts a page's text out ahead of its opening. It is called in idle time, one page after another. */
export function onAhead(run: Sort): void {
  sort = run;
  for (const [path, note] of kept) sortSoon(path, note);
}

let sorting: Promise<void> = Promise.resolve();

const idle = () =>
  new Promise<void>((run) => {
    if (typeof requestIdleCallback === "function") requestIdleCallback(() => run(), { timeout: 500 });
    else setTimeout(run, 0);
  });

function sortSoon(path: string, note: NoteFile): void {
  if (!sort) return;
  sorting = sorting.then(async () => {
    await idle();
    if (kept.get(path) !== note) return;
    try {
      await sort?.(splitFrontmatter(note.text).body);
    } catch {
      // Only done early: the page sorts its text out itself when it opens, and says what is wrong.
    }
  });
}

// A window that was away, or a computer that slept, may have missed what changed meanwhile.
if (typeof window !== "undefined") for (const back of ["focus", WAKE_EVENT]) window.addEventListener(back, () => forgetAhead());
