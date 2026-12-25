// Comments being written, kept on this computer until they are sent: for each
// vault, page and section, so that looking at another page or tab, or closing
// the window, loses none. A page is known by its id, or by its path while it
// has none; the path follows it when it is renamed. Every place that shows a
// page's comments shows the same words.

import { useSyncExternalStore } from "react";

import { fileRoot } from "../../../lib/vault/file-url";
import { nowAt } from "../../workspace/drafts";
import { readSaved } from "../../workspace/saved";

const PREFIX = "kasten.comment-drafts:";
/** Writes to storage wait this long, so typing doesn't write on every key. */
const DELAY_MS = 300;
/** The pages with unsent words that are kept, the latest first. */
export const MOST_PAGES = 100;
/** The part of a page its own comments are under: the page as a whole. */
export const WHOLE_PAGE = "";

export interface DraftPage {
  id: string | null;
  path: string;
}

interface Kept extends DraftPage {
  /** When it was last written in. */
  at: number;
  /** The words by the part of the page they are about. */
  texts: Readonly<Record<string, string>>;
}

/** The part of a page a section is: its title and which of that title it is. */
export const sectionPart = (title: string, nth: number): string => `${nth}:${title}`;

let key: string | null = null;
let pages: readonly Kept[] = [];
/** The pages whose words are not in storage yet. */
const waiting = new Map<string, DraftPage>();
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

const same = (kept: DraftPage, page: DraftPage): boolean => (kept.id && page.id ? kept.id === page.id : nowAt(kept.path) === page.path);
const nameOf = (page: DraftPage) => page.id ?? page.path;

function readAll(at: string): Kept[] {
  const list = (readSaved(at) as { pages?: unknown } | null)?.pages;
  if (!Array.isArray(list)) return [];
  return list.flatMap((one: Partial<Kept> | null) => {
    if (!one || typeof one.path !== "string" || typeof one.texts !== "object" || !one.texts) return [];
    const texts = Object.fromEntries(Object.entries(one.texts).filter(([, text]) => typeof text === "string"));
    return [{ id: typeof one.id === "string" ? one.id : null, path: one.path, at: Number(one.at) || 0, texts }];
  });
}

/** The unsent words of the vault that is open now. */
function current(): readonly Kept[] {
  const now = PREFIX + (fileRoot() ?? "");
  if (now !== key) {
    // What waits belongs to the vault before.
    writeCommentDrafts();
    waiting.clear();
    key = now;
    pages = readAll(now);
  }
  return pages;
}

/** Puts what was typed into storage now: as a field is left, hidden or closed. */
export function writeCommentDrafts(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  if (key === null || waiting.size === 0) return;
  // Another window may have written about other pages meanwhile.
  const changed = [...waiting.values()];
  const mine = pages.filter((kept) => changed.some((page) => same(kept, page)));
  const rest = readAll(key).filter((kept) => !changed.some((page) => same(kept, page)));
  const next = [...mine, ...rest].sort((a, b) => b.at - a.at).slice(0, MOST_PAGES);
  try {
    if (next.length > 0) localStorage.setItem(key, JSON.stringify({ pages: next }));
    else localStorage.removeItem(key);
    waiting.clear();
    pages = next;
  } catch {
    // Storage is full or off: the words stay in this window, and the next write tries again.
  }
}

/** Changes the words of a page's parts; empty ones go. */
function change(page: DraftPage, edit: (texts: Readonly<Record<string, string>>) => Record<string, string>): void {
  const all = current();
  const was = all.find((kept) => same(kept, page));
  const texts = Object.fromEntries(Object.entries(edit(was?.texts ?? {})).filter(([, text]) => text !== ""));
  const rest = all.filter((kept) => kept !== was);
  const id = page.id ?? was?.id ?? null;
  pages = Object.keys(texts).length > 0 ? [{ id, path: page.path, at: Date.now(), texts }, ...rest] : rest;
  waiting.set(nameOf(page), { id, path: page.path });
  timer ??= setTimeout(writeCommentDrafts, DELAY_MS);
  tell();
}

/** The unsent words of `part` of a page. */
export function commentDraft(page: DraftPage, part: string, parts?: readonly string[]): string {
  const texts = current().find((kept) => same(kept, page))?.texts;
  if (!texts) return "";
  // What was written for a section that is gone stands in the page's own field, not out of sight.
  if (part === WHOLE_PAGE && !texts[part] && parts) return Object.keys(texts).filter((one) => !parts.includes(one)).map((one) => texts[one]).join("\n\n");
  return texts[part] ?? "";
}

/** Keeps `text` as the unsent words of `part`. For the page as a whole they take in those of sections that are gone. */
export const setCommentDraft = (page: DraftPage, part: string, text: string, parts?: readonly string[]): void =>
  change(page, (texts) => ({ ...(part === WHOLE_PAGE && parts ? Object.fromEntries(Object.entries(texts).filter(([one]) => parts.includes(one))) : texts), [part]: text }));

/** The words of `part` were sent as `sent`: they go, but not what was typed since. */
export function commentSent(page: DraftPage, part: string, sent: string, parts?: readonly string[]): void {
  const now = commentDraft(page, part, parts);
  setCommentDraft(page, part, now.startsWith(sent) ? now.slice(sent.length).trimStart() : now, parts);
  writeCommentDrafts();
}

/** The sections of an open page are now called `after`: when just one of them has another name, its words go with it. */
export function partsRenamed(page: DraftPage, before: readonly string[], after: readonly string[]): void {
  if (before.length !== after.length) return;
  const other = before.flatMap((part, i) => (part === after[i] ? [] : [i]));
  const [from, to] = [before[other[0]!], after[other[0]!]];
  if (other.length !== 1 || !commentDraft(page, from!) || commentDraft(page, to!)) return;
  change(page, ({ [from!]: text, ...rest }) => ({ ...rest, [to!]: text! }));
}

/** Pages were moved or renamed: the words of those known by path go along. */
export function moveCommentDrafts(moves: ReadonlyMap<string, string>): void {
  for (const kept of current()) {
    const to = moves.get(nowAt(kept.path));
    if (to === undefined || to === kept.path) continue;
    waiting.set(nameOf(kept), { id: kept.id, path: kept.path });
    pages = pages.map((one) => (one === kept ? { ...kept, path: to } : one));
    waiting.set(kept.id ?? to, { id: kept.id, path: to });
  }
  if (waiting.size > 0) writeCommentDrafts();
  tell();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another window wrote: its words show here too, unless something typed here still waits.
  const heard = (event: StorageEvent) => {
    if (event.key !== key || key === null || waiting.size > 0) return;
    pages = readAll(key);
    listener();
  };
  window.addEventListener("storage", heard);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", heard);
  };
}

/** The unsent words of `part` of a page, as they are typed anywhere. `parts` are all the page has now. */
export function useCommentDraft(page: DraftPage, part: string, parts: readonly string[]): string {
  const read = () => commentDraft(page, part, parts);
  return useSyncExternalStore(subscribe, read, read);
}
