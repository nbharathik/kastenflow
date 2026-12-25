// Which token a colour becomes: the one that looks most like it, unless words that could be read no longer could, or a shape would vanish
// into what is behind it. A person may leave any place as it is, so each choice holds with its neighbours changed and unchanged.

import type { Theme } from "@kasten-slides/wasm";

import { type Candidate, apart, contrast, nearest } from "./colour.ts";
import { type Layer, type Paint, groundOf } from "./grounds.ts";

/** The contrast that ordinary words need. */
const READS = 4.5;
/** Over a picture nobody knows the ground, so words keep about the brightness they had. */
const ALIKE = 1.3;
/** Two colours this close cannot be told apart at a glance. */
const SEEN = 0.02;

const was = (paint: Paint): string => paint.hex;
const willBe = (paint: Paint): string => paint.next ?? paint.hex;

/** Words of one colour on their ground. */
export interface Ink {
  paint: Paint;
  on: readonly Layer[];
}

const worst = (ink: string, ground: readonly string[]): number => Math.min(...ground.map((hex) => contrast(ink, hex)));

/** Whether words stay as readable on `after` as they need to be, given how they read before. */
function reads(ink: string, before: number, after: readonly string[] | null): boolean {
  return after === null || worst(ink, after) >= Math.min(before, READS) - 1e-6;
}

export class ColourRules {
  private readonly order = new Map<string, Candidate[]>();

  constructor(private readonly theme: Theme) {}

  private near(hex: string): Candidate[] {
    let list = this.order.get(hex);
    if (!list) this.order.set(hex, (list = nearest(this.theme, hex)));
    return list;
  }

  /** The token for words. */
  ink({ paint, on }: Ink): Candidate | undefined {
    const [before, after] = [groundOf(on, was), groundOf(on, willBe)];
    if (!before) return this.near(paint.hex).find(({ hex }) => contrast(hex, paint.hex) <= ALIKE);
    const had = worst(paint.hex, before);
    return this.near(paint.hex).find(({ hex }) => reads(hex, had, before) && reads(hex, had, after));
  }

  /** The token for something painted: a fill, a line, a chart's series. `under` is what it is painted on, `inks` the words that stand on it, `taken` the colours it must not share. */
  paint(paint: Paint, under: readonly Layer[], inks: readonly Ink[] = [], taken: ReadonlySet<string> = new Set()): Candidate | undefined {
    const grounds = [groundOf(under, was), groundOf(under, willBe)];
    const words = inks.map((ink) => {
      const before = groundOf(ink.on, was);
      return { ink, had: before ? worst(ink.paint.hex, before) : null };
    });
    return this.near(paint.hex).find(({ hex }) => {
      if (taken.has(hex)) return false;
      const lost = grounds.some((ground) => ground?.some((behind) => apart(paint.hex, behind) >= SEEN && apart(hex, behind) < SEEN));
      if (lost) return false;
      const alone = (other: Paint): string => (other === paint ? hex : other.hex);
      const together = (other: Paint): string => (other === paint ? hex : willBe(other));
      return words.every(({ ink, had }) => had === null || [alone, together].every((now) => reads(ink.paint.hex, had, groundOf(ink.on, now))));
    });
  }
}
