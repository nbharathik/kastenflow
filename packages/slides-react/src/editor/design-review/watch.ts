// The deck kept while the host's assistant works on its design, and what is done about each slide it changed. The assistant writes the
// deck's file and the editor opens it again (`session.load`), which ends the undo history, so the way back is kept here: the deck as it
// was, and one engine operation for each slide put back.

import type { Deck, Slide } from "@kasten-slides/wasm";

import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { type DesignRow, THEME, advance, designRows, movedSlides, sameSlide } from "./changes.ts";

export type Decision = "kept" | "undone";

/** What there is to review. A new object after every change. */
export interface DesignReview {
  /** The deck as it was, and as the assistant left it; null when nothing is watched. */
  readonly decks: { before: Deck; after: Deck } | null;
  readonly rows: readonly DesignRow[];
  readonly decisions: ReadonlyMap<string, Decision>;
  /** The slides the person changed as well after the assistant had. */
  readonly touched: ReadonlySet<string>;
  /** The slides stand in another order. */
  readonly moved: boolean;
}

const NOTHING: DesignReview = { decks: null, rows: [], decisions: new Map(), touched: new Set(), moved: false };

/** "5 slides changed", or what else did. */
export function reviewWords({ rows, moved }: DesignReview): string {
  const slides = rows.filter((row) => row.id !== THEME).length;
  if (slides > 0) return `${slides} ${slides === 1 ? "slide" : "slides"} changed`;
  return rows.length > 0 || !moved ? "The theme changed" : "The order changed";
}

export class DesignWatch {
  private review: DesignReview = NOTHING;
  private base: Deck | null = null;
  /** The deck and the engine seen last: another engine means the deck was opened again from its file, so the change came from outside. */
  private last: Deck;
  private engine: EditorSession["core"];
  private touched = new Set<string>();
  /** A change of the review itself is being made. */
  private acting = false;
  /** The person was told that there is something to review. */
  private told = false;
  private ui: EditorUi | null = null;
  private readonly listeners = new Set<() => void>();
  private stops: (() => void)[] = [];

  constructor(private readonly session: EditorSession) {
    this.last = session.deck;
    this.engine = session.core;
    session.onDispose(() => this.stop());
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): DesignReview => this.review;

  /** Whether there is something to look at (what the assistant is doing now aside). */
  get waiting(): boolean {
    return this.review.rows.length > 0 || this.review.moved;
  }

  private get working(): boolean {
    return this.session.host.aiStatus?.current() === "working";
  }

  /** Keeps the deck as it is now, to compare with. What waits for a review from before is not forgotten: the older deck stays. */
  start(ui: EditorUi): void {
    this.ui = ui;
    this.told = false;
    if (this.waiting) return;
    this.keep();
    if (this.stops.length > 0) return;
    const status = this.session.host.aiStatus;
    this.stops = [this.session.subscribe(() => this.follow()), ...(status ? [status.subscribe(() => this.tell())] : [])];
  }

  /** Forgets the deck that was kept; everything stays as it is. */
  stop(): void {
    for (const stop of this.stops.splice(0)) stop();
    this.base = null;
    this.publish(NOTHING);
  }

  /** The review is over: what was not undone stays. While the assistant goes on, what it does next is compared with the deck as it is now. */
  finish(): void {
    if (this.working && this.base) this.keep();
    else this.stop();
  }

  /** Keeps a changed slide, or puts it back as it was; the other one of the two takes that back again. Each is one step of undo. */
  decide(id: string, decision: Decision): boolean {
    const row = this.review.rows.find((r) => r.id === id);
    if (!row || !this.review.decks) return false;
    const undone = this.review.decisions.get(id) === "undone";
    if (undone !== (decision === "undone") && !this.put(row, decision === "undone" ? "before" : "after")) return false;
    this.publish({ ...this.review, decisions: new Map(this.review.decisions).set(id, decision) });
    return true;
  }

  /** Puts the whole deck back as it was, in one step of undo, and ends the review. */
  undoAll(): boolean {
    const before = this.review.decks?.before;
    if (!before) return false;
    const deck = { ...before, slides: before.slides.map((slide) => this.commented(slide)) };
    if (!this.act(() => this.session.core.apply("replace_deck", { deck }))) return false;
    this.finish();
    return true;
  }

  private put(row: DesignRow, side: "before" | "after"): boolean {
    const deck = this.review.decks![side];
    const { core } = this.session;
    if (row.id === THEME) {
      const { deck: now } = this.session;
      // A slide keeps the layout it is on, also one that only the other theme has.
      const extra = now.theme.layouts.filter((layout) => now.slides.some((s) => s.layout === layout.name) && !deck.theme.layouts.some((l) => l.name === layout.name));
      return this.act(() => core.apply("replace_deck", { deck: { ...now, theme: { ...deck.theme, layouts: [...deck.theme.layouts, ...extra] } } }));
    }
    const slide = row[side];
    if (!slide) return this.act(() => core.apply("delete_slides", { ids: [row.id] }));
    const after = deck.slides[deck.slides.findIndex((s) => s.id === row.id) - 1]?.id;
    return this.act(() => core.apply("put_slide", { slide: this.commented(slide), ...(after ? { after } : {}) }));
  }

  /** The slide with the comments that are on it now: they are talk about the slide, not its design. */
  private commented(slide: Slide): Slide {
    const now = this.session.deck.slides.find((s) => s.id === slide.id);
    if (!now) return slide;
    const { comments: _old, ...rest } = slide;
    return now.comments ? { ...rest, comments: now.comments } : rest;
  }

  private act(change: () => unknown): boolean {
    this.acting = true;
    try {
      return this.session.run(() => (change(), true)) === true;
    } finally {
      this.acting = false;
    }
  }

  private keep(): void {
    this.base = this.last = this.session.deck;
    this.engine = this.session.core;
    this.touched = new Set();
    this.publish(NOTHING);
  }

  private follow(): void {
    const { deck, core } = this.session;
    if (deck === this.last || !this.base) return;
    const [was, outside] = [this.last, core !== this.engine];
    this.last = deck;
    this.engine = core;
    if (this.acting) return;
    if (!outside) {
      const moved = advance(this.base, was, deck);
      this.base = moved.deck;
      for (const id of moved.touched) this.touched.add(id);
    }
    const rows = designRows(this.base, deck);
    // What was decided holds for as long as the slide is the one it was decided for.
    const old = this.review;
    const stands = (row: DesignRow): boolean => old.decisions.get(row.id) === "kept" && sameSlide(old.rows.find((r) => r.id === row.id)?.after, row.after);
    const decisions = new Map(rows.filter(stands).map((row) => [row.id, "kept" as const]));
    this.publish({ decks: { before: this.base, after: deck }, rows, decisions, touched: new Set(this.touched), moved: movedSlides(this.base, deck) });
    this.tell();
  }

  /** Says once that there is something to review, where the assistant's tab, which has a line for it, is not open. */
  private tell(): void {
    if (this.told || !this.waiting || this.working) return;
    this.told = true;
    if (this.ui && this.ui.state.dock !== "ai") this.session.host.notify?.(`${reviewWords(this.review)}. Open the assistant to review.`);
  }

  private publish(review: DesignReview): void {
    if (review === this.review) return;
    this.review = review;
    for (const listener of [...this.listeners]) listener();
  }
}

const watches = new WeakMap<EditorSession, DesignWatch>();

/** The watch of an open deck, made when it is first asked for. */
export function designWatch(session: EditorSession): DesignWatch {
  let watch = watches.get(session);
  if (!watch) watches.set(session, (watch = new DesignWatch(session)));
  return watch;
}
