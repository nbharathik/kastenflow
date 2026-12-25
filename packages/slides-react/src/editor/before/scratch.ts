// A small deck with one slide in it, to try a change on before it is made: lint says there whether the change puts right what it is for and
// whether it makes something else wrong. The deck being edited, and its undo, know nothing of it.

import { type Deck, DeckEngine, type Issue, type Measures, type Slide } from "@kasten-slides/wasm";

import { measureProbes, measurerReady } from "../lint/measure.ts";

export type Operations = Parameters<DeckEngine["applyBatch"]>[0];

/** How big the words of the slide come out: measured where the page can, else the engine's estimate. */
const measured = (engine: DeckEngine, slide: string): Measures => (measurerReady() ? { slides: { [slide]: measureProbes(engine.deck.theme, engine.lintProbes(slide)) } } : engine.lintEstimate(slide));

export class Scratch {
  private readonly engine: DeckEngine;
  private readonly id: string;

  constructor(deck: Deck, slide: Slide) {
    const { archive: _, sections: __, ...rest } = deck;
    this.engine = DeckEngine.open(JSON.stringify({ ...rest, slides: [slide] }), 1);
    this.id = slide.id;
  }

  get slide(): Slide {
    return this.engine.deck.slides[0]!;
  }

  apply(operations: Operations): void {
    this.engine.applyBatch(operations);
  }

  /** What lint finds now. The sizes of words are left out where only colours matter, since they take the longest. */
  issues(sizes = true): readonly Issue[] {
    return this.engine.lintSlide(this.id, sizes ? { measures: measured(this.engine, this.id) } : {}).issues;
  }

  dispose(): void {
    this.engine.dispose();
  }
}

/** Runs `work` with a scratch deck and frees it. A slide the engine will not take on its own has nothing to try. */
export function withScratch<T>(deck: Deck, slide: Slide, work: (scratch: Scratch) => T): T | null {
  let scratch: Scratch | null = null;
  try {
    scratch = new Scratch(deck, slide);
    return work(scratch);
  } catch {
    return null;
  } finally {
    scratch?.dispose();
  }
}
