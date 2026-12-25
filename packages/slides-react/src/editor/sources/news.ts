// Whether the pages of a deck have changed since its slides were made, in few words, and which state of the pages the person has closed the
// line about: it comes back only when a page changes again.

import { pageFingerprint } from "@kasten-slides/wasm";

import { readStored, writeStored } from "../chrome/storage.ts";
import type { EditorSession } from "../session/session.ts";
import { type ReadAgain, followsTable, keptOf, readAgain } from "../chart-sheet/source.ts";
import { type ReviewRow, hasSources, reviewSources } from "./review.ts";

/** A page and how it read. */
type Seen = Record<string, string>;

export interface PageNews {
  text: string;
  /** The changed pages as they read now. */
  seen: Seen;
  /** The first chart whose numbers have changed, when that is what there is to look at. */
  chart?: { slide: string; id: string };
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

/** The charts whose table or view reads otherwise now, each table read once. Nothing of a chart whose table cannot be found: its dialog says why. */
async function chartNews(session: EditorSession): Promise<PageNews | null> {
  const charts = session.deck.slides.flatMap((slide) => slide.elements.flatMap((element) => (element.type === "chart" && followsTable(element) ? [{ slide: slide.id, element }] : [])));
  if (charts.length === 0) return null;
  const read = new Map<string, Promise<ReadAgain>>();
  const older: typeof charts = [];
  const seen: Seen = {};
  for (const chart of charts) {
    const { source } = chart.element;
    const key = JSON.stringify([source.page, source.id, source.tag, source.view, source.table, source.columns]);
    if (!read.has(key)) read.set(key, readAgain(session.host, source));
    const now = await read.get(key)!.catch(() => null);
    if (!now?.ok) continue;
    const markdown = keptOf(source, now.found.table);
    if (markdown === null || pageFingerprint(markdown) === source.hash) continue;
    older.push(chart);
    seen[`chart ${chart.element.id}`] = pageFingerprint(markdown);
  }
  const first = older[0];
  if (!first) return null;
  return { text: older.length === 1 ? "The numbers of 1 chart have changed" : `The numbers of ${older.length} charts have changed`, seen, chart: { slide: first.slide, id: first.element.id } };
}

/** What is new and the person has not closed: pages first, then the numbers of charts. */
export async function pageNews(session: EditorSession): Promise<PageNews | null> {
  const closed = readStored(KEY, {}, isSeen)[session.deck.id] ?? {};
  const open = (news: PageNews | null) => (news && !Object.entries(news.seen).every(([page, now]) => closed[page] === now) ? news : null);
  return open(await slideNews(session)) ?? open(await chartNews(session));
}

/** Reads each page once and says what is new; null when nothing is. */
async function slideNews(session: EditorSession): Promise<PageNews | null> {
  if (!session.host.readPage || !hasSources(session)) return null;
  const rows = (await reviewSources(session, { pictures: false })).filter((row) => row.state !== "missing");
  const text = newsText(rows);
  if (text === null) return null;
  const words = new Map<string, Set<string>>();
  for (const row of rows) words.set(row.page, (words.get(row.page) ?? new Set()).add(row.markdown));
  const seen = Object.fromEntries([...words].map(([page, parts]) => [page, pageFingerprint([...parts].join("\n"))]));
  return { text, seen };
}

export function closeNews(session: EditorSession, { seen }: PageNews): void {
  const { [session.deck.id]: before, ...others } = readStored(KEY, {}, isSeen);
  writeStored(KEY, { ...Object.fromEntries(Object.entries(others).slice(1 - MOST)), [session.deck.id]: { ...before, ...seen } });
}
