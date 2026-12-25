// A talk written in a page of the host: the page's sections are its slides. The host gives the Markdown; the plan says what each slide
// shows and what is said to it, and a maker draws the slides of a plan in one theme. A slide whose hash has not changed need not be
// made again, so typing costs one slide, however long the talk is.

import type { TalkEngine } from "../pkg/slides_wasm.js";
import { guard } from "./errors.ts";
import type { Deck, Slide, TalkSlide } from "./generated/index.ts";
import { glue } from "./glue.ts";

/** The sizes of pictures in pixels, by the path the page names them with. */
export type PictureSizes = Readonly<Record<string, readonly [number, number]>>;

/** Another way to show a slide; `look` is what the page keeps for it, empty for the one the slide has by itself. */
export interface TalkLook {
  look: string;
  label: string;
  hint: string;
  slide: Slide;
}

/** The page a deck is made from, which its slides remember. */
export interface TalkPage {
  page: string;
  id?: string | null;
  title: string;
}

/** The slides the page `markdown`, called `title`, makes. Nothing is drawn. */
export function talkPlan(markdown: string, title: string): TalkSlide[] {
  return JSON.parse(guard(() => glue.talkPlan(markdown, title))) as TalkSlide[];
}

/** Whether a paragraph with these words is said and not shown, when the page does not say otherwise. */
export const isSpoken = (text: string): boolean => glue.isSpoken(text);

/** Makes the slides of talks in one theme. Call `loadSlides` first, and `dispose` when done. */
export class TalkMaker {
  private readonly raw: TalkEngine;

  private constructor(raw: TalkEngine) {
    this.raw = raw;
  }

  /** In a built-in theme, by its name. */
  static create(theme: string): TalkMaker {
    return new TalkMaker(guard(() => glue.TalkEngine.create(theme)));
  }

  /** In the theme and page size of a deck, given as the text of its file. */
  static fromTemplate(deckText: string): TalkMaker {
    return new TalkMaker(guard(() => glue.TalkEngine.fromTemplate(deckText)));
  }

  /** An empty deck in this theme, to put slides in. */
  deck(title: string): Deck {
    return JSON.parse(guard(() => this.raw.deck(title))) as Deck;
  }

  /** A slide for each of `plan`, with the plan's ids and the notes to say. */
  slides(plan: readonly TalkSlide[], sizes: PictureSizes = {}): Slide[] {
    return plan.length === 0 ? [] : (JSON.parse(guard(() => this.raw.slides(JSON.stringify(plan), JSON.stringify(sizes)))) as Slide[]);
  }

  /** The looks a slide could have, the usual one first, each with the slide as it would be. */
  looks(slide: TalkSlide, sizes: PictureSizes = {}): TalkLook[] {
    return JSON.parse(guard(() => this.raw.looks(JSON.stringify(slide), JSON.stringify(sizes)))) as TalkLook[];
  }

  /** The text of a deck file with these slides; each remembers its page. */
  text(plan: readonly TalkSlide[], page: TalkPage, sizes: PictureSizes = {}, seed = Math.floor(Math.random() * Number.MAX_SAFE_INTEGER)): string {
    return guard(() => this.raw.text(JSON.stringify(plan), JSON.stringify(page), JSON.stringify(sizes), seed));
  }

  /** Frees the WebAssembly memory. The maker cannot be used afterwards. */
  dispose(): void {
    this.raw.free();
  }
}
