// The slides of a talk as the pane shows them: which picture belongs to which key from one reading of the page to the next, which slides
// have to be made again, and which one the caret is in. Plain functions, so the pane itself only draws.

import type { Slide, TalkSlide } from "@kasten-slides/wasm";

import type { TalkSpot } from "../pages/editor/talk/api";

/** One slide in the pane. The same object as before while nothing of it changed, so it is not drawn again. */
export interface Shown {
  /** Which place in the list it is to React: a slide whose words change keeps it. */
  key: number;
  plan: TalkSlide;
  slide: Slide;
}

/** What the pane says of a slide besides its picture. */
const samePlan = (a: TalkSlide, b: TalkSlide): boolean =>
  a.hash === b.hash && a.section === b.section && a.part === b.part && a.parts === b.parts && a.kind === b.kind && a.heading === b.heading && a.firstBlock === b.firstBlock && a.look === b.look;

/**
 * The slides of `plan`, each with the key it had. Slides that look the same keep theirs from the front and from the back; what changed
 * lies between. There a slide that only moved keeps its key, and the rest take the free ones in order, so the slide being written stays
 * the same one while its heading is typed.
 */
export function reconcile(before: readonly Shown[], plan: readonly TalkSlide[], slides: readonly Slide[], nextKey: () => number): Shown[] {
  const keys = new Array<number | undefined>(plan.length);
  const least = Math.min(before.length, plan.length);
  let head = 0;
  while (head < least && before[head]!.plan.hash === plan[head]!.hash) keys[head] = before[head++]!.key;
  let tail = 0;
  while (tail < least - head && before[before.length - 1 - tail]!.plan.hash === plan[plan.length - 1 - tail]!.hash) {
    keys[plan.length - 1 - tail] = before[before.length - 1 - tail]!.key;
    tail++;
  }
  const free = before.slice(head, before.length - tail);
  for (let i = head; i < plan.length - tail; i++) {
    const at = free.findIndex((shown) => shown.plan.hash === plan[i]!.hash);
    if (at >= 0) keys[i] = free.splice(at, 1)[0]!.key;
  }
  for (let i = head; i < plan.length - tail; i++) keys[i] ??= free.shift()?.key;
  const was = new Map(before.map((shown) => [shown.key, shown]));
  return plan.map((one, i) => {
    const key = keys[i] ?? nextKey();
    const old = was.get(key);
    return old && old.slide === slides[i] && samePlan(old.plan, one) ? old : { key, plan: one, slide: slides[i]! };
  });
}

/** Which slide of `plan` shows the block at `spot`: of the slides of its section the last that begins at it or before it. */
export function slideAt(plan: readonly TalkSlide[], spot: TalkSpot): number {
  let found = -1;
  for (const [i, one] of plan.entries()) {
    if (one.section > spot.section) break;
    // A section of which nothing is shown has no slide of its own: the one before it stands for it.
    if (one.section < spot.section || one.part === 0 || one.firstBlock <= spot.block) found = i;
  }
  return Math.max(0, found);
}

/** How many slides beyond those of the page are kept: undo, and going back and forth over a word, find theirs again. */
const SPARE = 120;

/** The slides made so far with one theme, by what is on them. */
export class SlideCache {
  private readonly made = new Map<string, Slide>();

  constructor(private readonly make: (missing: TalkSlide[]) => Slide[]) {}

  /** A slide for each of `plan`; only the ones not made yet are made. `suffix` says what else a picture hangs on: the sizes of its images. */
  slides(plan: readonly TalkSlide[], suffix: (one: TalkSlide) => string = () => ""): Slide[] {
    const names = plan.map((one) => one.hash + suffix(one));
    const missing = new Map<string, TalkSlide>();
    names.forEach((name, i) => {
      if (!this.made.has(name)) missing.set(name, plan[i]!);
    });
    if (missing.size > 0) {
      const slides = this.make([...missing.values()]);
      [...missing.keys()].forEach((name, i) => this.made.set(name, slides[i]!));
    }
    const found = names.map((name) => this.made.get(name)!);
    // The oldest go first, never one that is shown.
    if (this.made.size > plan.length + SPARE) {
      const shown = new Set(names);
      for (const name of this.made.keys()) {
        if (this.made.size <= plan.length + SPARE) break;
        if (!shown.has(name)) this.made.delete(name);
      }
    }
    return found;
  }
}

/** How long to leave the page alone before it is read again, from how long the last reading took: a long page is read less often, so typing in it stays as quick. */
export const restAfter = (took: number): number => (took <= 6 ? 0 : Math.min(300, Math.round(took * 5)));

/** Words said in a minute, and how long a slide is looked at before it is spoken to. */
const WORDS_A_MINUTE = 130;
const LOOK_SECONDS = 10;

/** How long the talk is, roughly: what is said at an ordinary pace, and a moment for each slide. */
export function lengthOf(plans: readonly TalkSlide[]): string {
  const words = plans.reduce((sum, one) => sum + (one.notes.match(/\S+/g)?.length ?? 0), 0);
  const minutes = Math.max(1, Math.round(words / WORDS_A_MINUTE + (plans.length * LOOK_SECONDS) / 60));
  return `${plans.length} slides, about ${minutes} min`;
}

/** The quiet words under a slide; none for an ordinary one. */
export function noteOf(plan: TalkSlide): string | null {
  if (plan.parts > 1) return `${plan.part + 1} of ${plan.parts}`;
  return plan.kind === "section" ? "Section" : null;
}

/** How a slide is read out. */
export function nameOf(plan: TalkSlide, index: number): string {
  const note = noteOf(plan);
  return `Slide ${index + 1}${plan.heading ? `, ${plan.heading}` : ""}${note ? `, ${note === "Section" ? "section" : note}` : ""}`;
}
