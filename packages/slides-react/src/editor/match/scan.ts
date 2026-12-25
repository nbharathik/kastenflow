// Finds what steps out of the deck's look on one slide: fonts, sizes and colours that are not the theme's own. It only reads; what each
// would become is worked out here too, so the list a person sees is exactly what a fix writes.

import type { Slide, Theme } from "@kasten-slides/wasm";

import { textStyleOf } from "../../text/text-style.ts";
import { hexOf, isColorToken } from "../../theme/index.ts";
import { ColourRules, type Ink } from "./colour-rules.ts";
import { TOKEN_NAMES } from "./colour.ts";
import { type Layer, type Paint, type Stack, fillLayer, stackOf } from "./grounds.ts";
import { fontFor, paragraphRole, sizeFor } from "./type-rules.ts";
import { type Drawn, type Path, wordsIn } from "./walk.ts";

export type Kind = "font" | "size" | "color";

/** One value to write: where in the element, and what (null takes the setting off, so the theme's shows). */
export interface Spot {
  path: Path;
  to: string | number | null;
}

/** One value on one element, and what it becomes. */
export interface Find {
  kind: Kind;
  /** The value as a person reads it: a family, a size in points, `#rrggbb`. */
  from: string;
  /** What it becomes, read the same way; a colour by the name of its token. */
  to: string;
  /** The colour it becomes, to show. */
  hex?: string;
  /** Null is the slide's background. */
  element: string | null;
  within: readonly string[];
  locked: boolean;
  spots: Spot[];
}

/** A colour that is set somewhere, and is not a token. */
interface Loose {
  paint: Paint;
  at: Pick<Drawn, "within" | "locked"> & { element: string | null };
  path: Path;
}

const number = (n: number): string => String(Math.round(n * 100) / 100);

class SlideScan {
  readonly finds = new Map<string, Find>();
  private readonly rules: ColourRules;
  private readonly inks: (Ink & { loose?: Loose })[] = [];
  /** What is painted, bottom to top, with what is under it. */
  private readonly paints: { loose: Loose; under: readonly Layer[]; taken?: (paint: Paint) => ReadonlySet<string> }[] = [];

  constructor(
    private readonly theme: Theme,
    private readonly slide: Slide,
  ) {
    this.rules = new ColourRules(theme);
  }

  run(): Find[] {
    const stack = stackOf(this.theme, this.slide);
    const paper = stack.page?.paints[0];
    if (paper) this.painted(paper, this.slide.background?.color, { element: null, within: [], locked: false }, ["color"], []);
    stack.drawn.forEach((drawn, i) => this.element(stack, drawn, i));
    this.decide();
    return [...this.finds.values()];
  }

  private note(kind: Kind, from: string, to: string, at: Loose["at"], spot: Spot, hex?: string): void {
    const key = JSON.stringify([kind, from.toLowerCase(), to, at.element]);
    const known = this.finds.get(key);
    if (known) known.spots.push(spot);
    else this.finds.set(key, { kind, from, to, ...(hex ? { hex } : {}), element: at.element, within: at.within, locked: at.locked, spots: [spot] });
  }

  /** Takes a colour that is set and not a token for one to decide about. */
  private painted(paint: Paint, value: string | null | undefined, at: Loose["at"], path: Path, under: readonly Layer[], taken?: (paint: Paint) => ReadonlySet<string>): void {
    if (value && !isColorToken(value) && hexOf(this.theme, value)) this.paints.push({ loose: { paint, at, path }, under, ...(taken ? { taken } : {}) });
  }

  private element(stack: Stack, drawn: Drawn, i: number): void {
    const { element, within, locked } = drawn;
    const at = { element: element.id, within, locked };
    const { style } = element;
    const under = stack.under(i);
    const own = stack.fills[i]!;
    const line = (value: string | null | undefined, path: Path, on: readonly Layer[]): void => {
      const hex = value ? hexOf(this.theme, value) : null;
      if (hex) this.painted({ hex }, value, at, path, on);
    };
    if (style?.gradient) {
      style.gradient.stops.forEach((stop, n) => {
        // The paints of a blend are its stops, in order, as long as every one of them is a colour.
        const paint = own[0]?.paints.length === style.gradient!.stops.length ? own[0].paints[n]! : { hex: hexOf(this.theme, stop.color) ?? "#000000" };
        this.painted(paint, stop.color, at, ["style", "gradient", "stops", n, "color"], under);
      });
      line(style.fill?.color, ["style", "fill", "color"], under);
    } else if (own[0]) this.painted(own[0].paints[0]!, style?.fill?.color, at, ["style", "fill", "color"], under);
    else line(style?.fill?.color, ["style", "fill", "color"], under);
    line(style?.stroke?.color, ["style", "stroke", "color"], under);

    const on = [...under, ...own];
    if (element.type === "math" && element.color) this.ink(element.color, on, at, ["color"]);
    if (element.type === "math") this.size(at, ["fontSize"], sizeFor(this.theme, "body", 32, element.fontSize), element.fontSize);
    if (element.type === "code") this.size(at, ["fontSize"], sizeFor(this.theme, "code", this.theme.textStyles.code?.size ?? 16, element.fontSize), element.fontSize);
    if (element.type === "chart") {
      const series = element.series.map((one, n) => ({ hex: hexOf(this.theme, one.color ?? `accent${(n % 6) + 1}`) ?? "#000000" }) as Paint);
      // Two series that differ go on differing.
      const taken = (paint: Paint): ReadonlySet<string> => new Set(series.filter((other) => other.hex !== paint.hex).flatMap((other) => [other.hex, ...(other.next ? [other.next] : [])]));
      element.series.forEach((one, n) => this.painted(series[n]!, one.color, at, ["series", n, "color"], on, taken));
    }
    for (const words of wordsIn(this.theme, this.slide, drawn)) {
      let ground = on;
      if (words.cell) {
        const { cell, look } = words.cell;
        const [fill] = fillLayer(this.theme, cell.fill ?? look?.fill);
        const path = words.path.slice(0, -1);
        if (fill) {
          this.painted(fill.paints[0]!, cell.fill?.color, at, [...path, "fill", "color"], on);
          ground = [...on, fill];
        }
        for (const side of ["top", "right", "bottom", "left"] as const) line(cell.borders?.[side]?.color, [...path, "borders", side, "color"], on);
      }
      this.text(words, ground, at);
    }
  }

  private ink(value: string, on: readonly Layer[], at: Loose["at"], path: Path | null): void {
    const hex = hexOf(this.theme, value);
    if (!hex) return;
    const paint: Paint = { hex };
    this.inks.push({ paint, on, ...(path && !isColorToken(value) ? { loose: { paint, at, path } } : {}) });
  }

  private size(at: Loose["at"], path: Path, change: ReturnType<typeof sizeFor>, from: number | null | undefined): void {
    if (change && from != null) this.note("size", number(from), number(change.shows), at, { path, to: change.write });
  }

  private text({ text, path, base, cell }: ReturnType<typeof wordsIn>[number], ground: readonly Layer[], at: Loose["at"]): void {
    const { theme } = this;
    text.paragraphs.forEach((paragraph, p) => {
      const style = textStyleOf(theme, base, paragraph);
      const role = paragraphRole(theme, base, paragraph);
      const here = [...path, "paragraphs", p];
      if (paragraph.bulletColor) this.ink(paragraph.bulletColor, ground, at, [...here, "bulletColor"]);
      paragraph.runs.forEach((run, r) => {
        const own = [...here, "runs", r];
        const font = fontFor(theme, role, run);
        if (font) this.note("font", run.font!.trim(), font.shows, at, { path: [...own, "font"], to: font.write });
        this.size(at, [...own, "size"], sizeFor(theme, run.code ? "code" : role, style.size, run.size), run.size);
        let on = ground;
        if (run.highlight) {
          const [mark] = fillLayer(theme, { color: run.highlight });
          if (mark) {
            this.painted(mark.paints[0]!, run.highlight, at, [...own, "highlight"], ground);
            on = [...ground, mark];
          }
        }
        // A link is drawn in the theme's link colour, whatever it says itself.
        if (run.link) this.ink("accent1", on, at, null);
        else if (run.color && hexOf(theme, run.color)) this.ink(run.color, on, at, [...own, "color"]);
        else if (run.t.trim() !== "") this.ink(cell?.look?.text ?? style.color, on, at, null);
      });
    });
  }

  /** The grounds first, with the words on them as they are; then the words, on the grounds as they were and as they will be. */
  private decide(): void {
    for (const { loose, under, taken } of this.paints) {
      const on = this.inks.filter((ink) => ink.on.some((layer) => layer?.paints.includes(loose.paint)));
      const to = this.rules.paint(loose.paint, under, on, taken?.(loose.paint));
      if (!to) continue;
      loose.paint.next = to.hex;
      this.note("color", loose.paint.hex, TOKEN_NAMES[to.token], loose.at, { path: loose.path, to: to.token }, to.hex);
    }
    for (const ink of this.inks) {
      const to = ink.loose ? this.rules.ink(ink) : undefined;
      if (to) this.note("color", ink.paint.hex, TOKEN_NAMES[to.token], ink.loose!.at, { path: ink.loose!.path, to: to.token }, to.hex);
    }
  }
}

/** What steps out of the look of `theme` on this slide. */
export const scanSlide = (theme: Theme, slide: Slide): Find[] => new SlideScan(theme, slide).run();
