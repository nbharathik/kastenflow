// Whether the pages of a deck have changed since its slides were made, in few words, and which state of the pages the person has closed the
// line about: it comes back only when a page changes again.

import { pageFingerprint } from "@kasten-slides/wasm";

import { readStored, writeStored } from "../chrome/storage.ts";
import type { EditorSession } from "../session/session.ts";
import { type ReviewRow, hasSources, reviewSources } from "./review.ts";

/** A page and how it read. */
type Seen = Record<string, string>;

export interface PageNews {
  text: string;
  /** The changed pages as they read now. */
  seen: Seen;
}

const KEY = "page-news";
/** The most decks remembered; the oldest go first. */
const MOST = 100;

const isSeen = (value: unknown): value is Record<string, Seen> => typeof value === "object" && value !== null && !Array.isArray(value);

/** Slides that are older are said first: they are what the person would show. */
export function newsText(rows: readonly ReviewRow[]): string | null {
  const of = (...states: ReviewRow["state"][]): ReviewRow[] => rows.filter((row) => states.includes(row.state));
  const older = of("update", "edited");
  const slides = new Set(older.map((row) => row.slide)).size;
  if (slides > 0) {
    const pages = new Set(older.map((row) => row.page)).size;
    if (slides === 1) return "1 slide is older than its page";
    return `${slides} slides are older than their ${pages === 1 ? "page" : "pages"}`;
  }
  const added = of("new").length;
  if (added > 0) return added === 1 ? "The page has 1 new section" : `The page has ${added} new sections`;
  const gone = of("gone").length;
  if (gone > 0) return gone === 1 ? "1 slide is no longer in its page" : `${gone} slides are no longer in their page`;
  return null;
}

/** Reads each page once and says what is new; null when nothing is, or when the person has closed the line about just this. */
export async function pageNews(session: EditorSession): Promise<PageNews | null> {
  if (!session.host.readPage || !hasSources(session)) return null;
  const rows = (await reviewSources(session, { pictures: false })).filter((row) => row.state !== "missing");
  const text = newsText(rows);
  if (text === null) return null;
  const words = new Map<string, Set<string>>();
  for (const row of rows) words.set(row.page, (words.get(row.page) ?? new Set()).add(row.markdown));
  const seen = Object.fromEntries([...words].map(([page, parts]) => [page, pageFingerprint([...parts].join("\n"))]));
  const closed = readStored(KEY, {}, isSeen)[session.deck.id] ?? {};
  return Object.entries(seen).every(([page, now]) => closed[page] === now) ? null : { text, seen };
}

export function closeNews(session: EditorSession, { seen }: PageNews): void {
  const { [session.deck.id]: before, ...others } = readStored(KEY, {}, isSeen);
  writeStored(KEY, { ...Object.fromEntries(Object.entries(others).slice(1 - MOST)), [session.deck.id]: { ...before, ...seen } });
}
