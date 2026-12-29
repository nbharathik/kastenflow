// What a show leaves for afterwards: the questions people asked, with the slide they were asked at, and how long each slide was up. The
// questions are kept in this browser as they come, so that a show that ends badly loses none.

import type { Deck } from "@kasten-slides/wasm";

import { slideTitle } from "../editor/dialogs/slide-title.ts";

export interface AskedQuestion {
  text: string;
  /** The slide's id; null when none was up. */
  slide: string | null;
  /** When, in milliseconds. */
  at: number;
}

/** What the host is given when a show is over. */
export interface ShowReport {
  title: string;
  /** When the show began and ended, in milliseconds. */
  from: number;
  to: number;
  questions: { text: string; slide: string | null }[];
  /** Every slide that was up, in the deck's order, by its number and title. */
  slides: { name: string; ms: number }[];
}

const keyOf = (deckId: string): string => `ks-questions:${deckId}`;
const LONGEST = 1000;

export function keptQuestions(deckId: string): AskedQuestion[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(keyOf(deckId)) ?? "[]");
    return Array.isArray(kept) ? kept.filter((one): one is AskedQuestion => typeof one === "object" && one !== null && typeof (one as AskedQuestion).text === "string") : [];
  } catch {
    return [];
  }
}

function keep(deckId: string, questions: readonly AskedQuestion[]): void {
  try {
    if (questions.length === 0) localStorage.removeItem(keyOf(deckId));
    else localStorage.setItem(keyOf(deckId), JSON.stringify(questions));
  } catch {
    // Nothing is remembered; the show that is up still has them.
  }
}

export class ShowLog {
  private readonly times = new Map<string, number>();
  private slide: string | null = null;
  private at: number;
  private questions: AskedQuestion[];

  constructor(
    private readonly deckId: string,
    private readonly now: () => number = Date.now,
  ) {
    this.at = now();
    // What a show before this one could not hand on.
    this.questions = keptQuestions(deckId);
  }

  readonly from = Date.now();

  /** Another slide is up (null: none is). */
  onSlide(slide: string | null): void {
    const now = this.now();
    if (this.slide !== null) this.times.set(this.slide, (this.times.get(this.slide) ?? 0) + now - this.at);
    this.slide = slide;
    this.at = now;
  }

  ask(text: string, slide: string | null): void {
    const said = text.trim().slice(0, LONGEST);
    if (said === "") return;
    this.questions = [...this.questions, { text: said, slide, at: this.now() }];
    keep(this.deckId, this.questions);
  }

  /** What there is to hand on; null when nobody asked anything. */
  report(deck: Pick<Deck, "title" | "slides">): ShowReport | null {
    this.onSlide(null);
    if (this.questions.length === 0) return null;
    const names = new Map(deck.slides.filter((slide) => !slide.hidden).map((slide, i) => [slide.id, `${i + 1}. ${slideTitle(slide)}`]));
    return {
      title: deck.title,
      from: this.from,
      to: this.now(),
      questions: this.questions.map(({ text, slide }) => ({ text, slide: (slide !== null && names.get(slide)) || null })),
      slides: [...names].flatMap(([id, name]) => (this.times.has(id) ? [{ name, ms: this.times.get(id) ?? 0 }] : [])),
    };
  }

  /** They have been handed on. */
  forget(): void {
    this.questions = [];
    keep(this.deckId, []);
  }
}
