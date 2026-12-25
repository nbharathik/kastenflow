// How each deck's editor window was last left (the panel, the slide and picks, the filmstrip), kept for as long as the app runs.
// A deck tab that was put away (another tab came forward and the keep-alive limit sent this one's view away) opens again on it
// instead of on the first slide with nothing open. Of all that, the slide each deck was left at is also kept with the vault's window
// (workspace/vault-window.ts), so that a deck goes on there after a restart. Nothing about a deck's content is stored here.

import type { UiSnapshot } from "@kasten-slides/react";

import { keep, kept as record, openRecord } from "../workspace/vault-window";

/** The decks remembered; the oldest is forgotten past this, since a long session opens many. */
const MAX_DECKS = 40;
/** The slides kept over a restart: a line each. */
const MAX_LEFT = 200;
/** Slides turned one after the other are written down once. */
const WRITE_AFTER_MS = 400;

/** Where a deck was left: the slide, and which one it was (from 0), for when it is gone. */
export interface LeftAt {
  slide: string;
  at: number;
}

const kept = new Map<string, UiSnapshot>();
let left = new Map<string, LeftAt>();
/** The vault that `kept` and `left` are about. */
let vault: string | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function write(): void {
  if (timer === undefined) return;
  clearTimeout(timer);
  timer = undefined;
  if (openRecord() === vault) keep({ deckSlides: Object.fromEntries([...left].map(([deck, { slide, at }]) => [deck, [slide, at]])) });
}

function readLeft(): Map<string, LeftAt> {
  const saved = record()?.deckSlides;
  const read = new Map<string, LeftAt>();
  if (!saved || typeof saved !== "object") return read;
  for (const [deck, value] of Object.entries(saved)) {
    if (Array.isArray(value) && typeof value[0] === "string" && Number.isInteger(value[1]) && value[1] >= 0) read.set(deck, { slide: value[0], at: value[1] as number });
  }
  return read;
}

/** Another vault has decks of its own, under the same paths perhaps. */
function sameVault(): void {
  const now = openRecord();
  if (now === vault) return;
  clearTimeout(timer);
  timer = undefined;
  if (vault !== null) kept.clear();
  vault = now;
  left = readLeft();
}

/** Where `deck` was left, in this run or an earlier one. */
export function leftAt(deck: string): LeftAt | undefined {
  sameVault();
  return left.get(deck);
}

/** The decks that were left at some slide, the last one first. */
export function decksLeft(): string[] {
  sameVault();
  return [...left.keys()].reverse();
}

const onlySlide = (slideId: string): UiSnapshot => ({ panel: null, dock: null, view: "edit", slideId, slideSelection: [], selection: [], filmstripOpen: true, filmstripWidth: null, filmstripScroll: 0 });

/** How the editor of `deck` was left, if it was; after a restart, only the slide. */
export function deckUi(deck: string): UiSnapshot | undefined {
  const at = leftAt(deck);
  return kept.get(deck) ?? (at && onlySlide(at.slide));
}

/** Notes how the editor of `deck` stands now; `at` is which slide is shown, from 0. */
export function keepDeckUi(deck: string, snapshot: UiSnapshot, at?: number): void {
  const before = leftAt(deck);
  kept.delete(deck);
  kept.set(deck, snapshot);
  while (kept.size > MAX_DECKS) kept.delete(kept.keys().next().value as string);
  const place = at ?? before?.at ?? 0;
  if (!snapshot.slideId || (before?.slide === snapshot.slideId && before.at === place)) return;
  left.delete(deck);
  left.set(deck, { slide: snapshot.slideId, at: place });
  while (left.size > MAX_LEFT) left.delete(left.keys().next().value as string);
  timer ??= setTimeout(write, WRITE_AFTER_MS);
}

if (typeof window !== "undefined") window.addEventListener("pagehide", write);

/** Lets go of what was kept (a deck that was deleted). */
export function forgetDeckUi(deck: string): void {
  sameVault();
  kept.delete(deck);
  if (left.delete(deck)) timer ??= setTimeout(write, WRITE_AFTER_MS);
}

/** An editor that is open now (shown, or kept ready out of sight): just what is needed to open a panel in it, or a slide. One deck can be open in two panes. */
interface LiveDeck {
  deck: string;
  pane: string;
  ui: { openDock(dock: "ai"): void };
  goTo?: ((slide: string) => void) | undefined;
}
const live = new Set<LiveDeck>();

/** Notes an editor that was opened for `deck` in `pane`; returns how to forget it, and it alone, when it is closed. */
export function addLiveDeck(deck: string, pane: string, ui: LiveDeck["ui"], goTo?: LiveDeck["goTo"]): () => void {
  const open = { deck, pane, ui, goTo };
  live.add(open);
  return () => void live.delete(open);
}

/**
 * Opens the deck's assistant (the column at the right): now when its editor is open in `pane` (the one the person is taken to; any pane when
 * it is left out), else the next time it is shown. How a click on a working chat brings the person to it.
 */
export function wantAssistant(deck: string, pane?: string): void {
  const open = [...live].filter((one) => one.deck === deck && (pane === undefined || one.pane === pane)).at(-1);
  if (open) return open.ui.openDock("ai");
  const now = deckUi(deck);
  keepDeckUi(deck, { ...(now ?? onlySlide("")), dock: "ai" });
}

/** Shows `slide` in every editor of the deck that is open. Answers whether there was one. */
export function showSlideIn(deck: string, slide: string): boolean {
  const open = [...live].filter((one) => one.deck === deck && one.goTo);
  for (const one of open) one.goTo?.(slide);
  return open.length > 0;
}

/** For tests: forgets every deck. */
export function resetDeckUi(): void {
  clearTimeout(timer);
  timer = undefined;
  kept.clear();
  left.clear();
  vault = null;
}
