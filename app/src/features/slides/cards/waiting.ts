// What waits on a deck, for the one quiet line on its card: an agent's proposal, an open comment, slides older than the page they were made
// from. Only what the app holds already is looked at: the review queue, and the decks whose cards were read to draw them. The pages of such
// a deck are read when the window is at rest, and only when the deck names any.

import type { Deck, Element, PageSource } from "@kasten-slides/wasm";
import { useEffect, useMemo, useState } from "react";

import { whenIdle } from "../../../lib/idle";
import { setCapped } from "../../../lib/lru";
import type { DeckInfo, VaultClient } from "../../../lib/vault/types";
import { useReview } from "../../review/store";
import { useWorkspace } from "../../workspace/store";
import { type WaitKind, usePutAway } from "./put-away";

export interface Waiting {
  kind: WaitKind;
  text: string;
  /** What exactly waits: when all of it was put away the line is gone, until something new comes. */
  ids: string[];
  /** The slide it is about, when it is about one. */
  slide?: { slide: string; at: number };
}

const counted = (n: number, one: string, more: string) => (n === 1 ? one : `${n.toLocaleString()} ${more}`);

/** The open comments of a deck. */
export function commentsOn(deck: Deck): Waiting | null {
  const open = deck.slides.flatMap((slide, at) => (slide.comments ?? []).filter((comment) => !comment.resolved).map((comment) => ({ id: comment.id, slide: slide.id, at })));
  if (open.length === 0) return null;
  return { kind: "comments", text: counted(open.length, "1 open comment", "open comments"), ids: open.map(({ id }) => id), slide: { slide: open[0]!.slide, at: open[0]!.at } };
}

type Synced = PageSource & { hash: string };

/** What on the slides is kept in step with a whole page or a section of one. Parts of a page are left to the editor, which knows how to find them again. */
function synced(deck: Deck): { source: Synced; at: number }[] {
  const found: { source: Synced; at: number }[] = [];
  const walk = (elements: readonly Element[], at: number): void => {
    for (const element of elements) {
      const { source } = element;
      if (source?.sync && source.hash && (source.kind === "contents" || source.kind === "section")) found.push({ source: source as Synced, at });
      if (element.type === "group") walk(element.children, at);
    }
  };
  deck.slides.forEach((slide, at) => walk(slide.elements ?? [], at));
  return found;
}

/** The pages a deck's slides were made from. */
export const pagesOf = (deck: Deck): string[] => [...new Set([...synced(deck).map(({ source }) => source.page), ...deck.slides.flatMap((slide) => (slide.talk ? [slide.talk.page] : []))])];

/** The slides that are older than their page, by their place. */
async function olderSlides(client: VaultClient, deck: Deck): Promise<number[]> {
  const { DeckEngine, loadSlides, pageBody, pageFingerprint, pageSection } = await import("@kasten-slides/wasm");
  await loadSlides();
  const older = new Set<number>();
  const elements = synced(deck);
  for (const page of pagesOf(deck)) {
    // A page that is gone or cannot be read says nothing about the slides here; the editor tells of it.
    const file = await client.read(page).catch(() => null);
    if (!file) continue;
    const body = pageBody(file.text);
    for (const { source, at } of elements) {
      if (source.page !== page) continue;
      const now = source.section ? pageSection(body, source.section) : body;
      if (now !== null && pageFingerprint(now) !== source.hash) older.add(at);
    }
    if (!deck.slides.some((slide) => slide.talk?.page === page)) continue;
    const engine = DeckEngine.open(JSON.stringify(deck));
    try {
      for (const change of engine.talkChanges(body, file.meta.title, undefined, page)) {
        if (change.state === "update" || change.state === "edited") older.add(deck.slides.findIndex((slide) => slide.id === change.slide));
      }
    } finally {
      engine.dispose();
    }
  }
  return [...older].filter((at) => at >= 0).sort((a, b) => a - b);
}

/** What was found, by deck file and the state of its pages. */
const found = new Map<string, Waiting | null>();
const MOST = 300;

/** Whether slides are older than their page, looked up once for each state of the deck and its pages. */
function useOlder(info: DeckInfo, deck: Deck | null): Waiting | null {
  const notes = useWorkspace((s) => s.notes);
  const client = useWorkspace((s) => s.client);
  const stamps = useMemo(() => {
    const pages = deck ? pagesOf(deck) : [];
    return pages.length === 0 ? [] : notes.filter((note) => pages.includes(note.path)).map((note) => `${note.path}@${note.modified}`);
  }, [deck, notes]);
  const key = stamps.length > 0 ? `${info.path}@${info.modified}\n${stamps.join("\n")}` : null;
  const [, setSeen] = useState(0);
  useEffect(() => {
    if (key === null || !deck || !client || found.has(key)) return;
    let live = true;
    const stop = whenIdle(() => {
      olderSlides(client, deck).then(
        (older) => {
          const text = counted(older.length, "1 slide is older than its page", "slides are older than their page");
          setCapped(found, key, older.length > 0 ? { kind: "page", text, ids: stamps, slide: { slide: deck.slides[older[0]!]!.id, at: older[0]! } } : null, MOST);
          if (live) setSeen((n) => n + 1);
        },
        () => {
          // Not known, so nothing is said; the editor looks again when the deck is open.
        },
      );
    });
    return () => {
      live = false;
      stop();
    };
  }, [key, deck, client, stamps]);
  return (key !== null && found.get(key)) || null;
}

/** The one thing to say on a deck's card, the most pressing first; null when nothing waits or all of it was put away. */
export function useWaiting(info: DeckInfo, deck: Deck | null): Waiting | null {
  const proposals = useReview((s) => s.proposals);
  const older = useOlder(info, deck);
  const away = usePutAway((s) => s.away[info.path]);
  return useMemo(() => {
    const mine = proposals.filter((proposal) => proposal.target?.path === info.path);
    const asks: Waiting | null = mine.length > 0 ? { kind: "proposals", text: counted(mine.length, "1 proposal to look at", "proposals to look at"), ids: mine.map(({ id }) => id) } : null;
    const all = [asks, deck && commentsOn(deck), older];
    return all.find((one) => one && one.ids.some((id) => !away?.[one.kind]?.includes(id))) ?? null;
  }, [proposals, older, away, deck, info.path]);
}

/** For tests: forgets what was found. */
export const resetWaiting = (): void => found.clear();
