// Makes the pictures and films that stand for the animations of a deck in a file. What is the still in the deck's colours is only
// painted again. The program runs for the rest: the steps, a film, values of the slide's own; and only one that this computer knows,
// because whoever exports a deck has not agreed to run what came with it. One that cannot run is its still, and the export says so.

import type { AnimationFile, AnimationTheme } from "@kasten-slides/animation";
import type { Deck, ExportWarning, Slide, Theme } from "@kasten-slides/wasm";

import { playableOf } from "../animation/playable.ts";
import { type Picture, animationOf, animationsIn, showingAt } from "../animation/use.ts";
import type { AnimationHost } from "../editor/animation-host.ts";
import { paperOf } from "../render/paper.ts";
import { boxOf } from "../theme/index.ts";
import { type AnimationsAs, type Drawn, type Film, deckOfPictures } from "./animation-pictures.ts";
import type { ExportJob } from "./job.ts";
import { rasterizeSvg } from "./svg-twins.ts";

type Animations = Awaited<ReturnType<typeof load>>;

/** The animation package and the deck's look in its terms, which load it: with the first animation. */
const load = async () => {
  const [animations, { lookOf }] = await Promise.all([import("@kasten-slides/animation"), import("../animation/look.ts")]);
  return { ...animations, lookOf };
};

/** The still of an animation's file in the deck's look, as a `data:` address; undefined for a file that cannot be read. */
export async function paintedStill(bytes: Uint8Array, theme: Theme, paper: string): Promise<string | undefined> {
  try {
    const { lookOf, readAnimation, stillWithFonts } = await load();
    return await stillWithFonts(readAnimation(new TextDecoder().decode(bytes)), lookOf(theme, paper));
  } catch {
    // The file's own still is shown as it is.
    return undefined;
  }
}

/** The SVG that a `data:` address made of text holds. The poster of a film has the film's `paper` behind it; any other lets the slide through. */
const svgIn = (url: string, paper: string | null): Uint8Array => {
  const svg = decodeURIComponent(url.slice(url.indexOf(",") + 1));
  return new TextEncoder().encode(paper ? svg.replace(/^<svg\b[^>]*>/, (tag) => `${tag}<rect width="100%" height="100%" fill="${paper}"/>`) : svg);
};

export interface StudioTools {
  /** The host's animations; without them no program runs. */
  animations?: Pick<AnimationHost, "open"> | undefined;
  /** Reads a file of the deck. */
  read(path: string): Promise<Uint8Array | undefined>;
  /** Pictures as PNG about twice the size of their box, for a program that wants no SVG. */
  png?: boolean;
  /** The slides that will be in the file; all when left out. */
  shown?: (slide: Slide) => boolean;
}

export interface PicturedDeck {
  deck: Deck;
  /** The pictures and films the deck now names, by their names. */
  pictures: Map<string, Uint8Array>;
  warnings: ExportWarning[];
}

/** The widest picture made for a file, and the widest film, in pixels. */
const MOST_WIDE = 3840;
const FILM_WIDE = 1920;

class Studio {
  readonly pictures = new Map<string, Uint8Array>();
  readonly warnings: ExportWarning[] = [];
  private readonly kept = new Map<string, Promise<Drawn | null>>();
  private readonly files = new Map<string, ReturnType<Studio["read"]>>();
  private made = 0;

  constructor(
    private readonly animations: Animations,
    private readonly theme: Theme,
    private readonly as: AnimationsAs,
    private readonly tools: StudioTools,
    private readonly job: ExportJob,
  ) {}

  private async read(path: string): Promise<{ file: AnimationFile; inputs: Record<string, string>; known: boolean } | null> {
    const opened = await this.tools.animations?.open(path).catch(() => null);
    const bytes = opened ? undefined : await this.tools.read(path);
    const text = opened?.text ?? (bytes && new TextDecoder().decode(bytes));
    if (text === undefined) return null;
    try {
      return { file: this.animations.readAnimation(text), inputs: opened?.inputs ?? {}, known: opened?.known ?? false };
    } catch {
      // No animation after all: it goes into the file as the picture it is.
      return null;
    }
  }

  private open(path: string): ReturnType<Studio["read"]> {
    const open = this.files.get(path) ?? this.read(path);
    this.files.set(path, open);
    return open;
  }

  private keep(name: string, bytes: Uint8Array): string {
    this.pictures.set(name, bytes);
    return name;
  }

  /** The pictures of one element; those of another that would look the same are used again. */
  async draw(slide: Slide, element: Picture): Promise<Drawn | null> {
    const paper = paperOf(this.theme, slide);
    const showings = Array.from({ length: (slide.steps ?? 0) + 1 }, (_, step) => showingAt(element, step).kind);
    const wants = { steps: this.as === "steps" && showings.includes("step"), waits: this.as === "steps" && showings.includes("waits"), film: this.as === "film" };
    const { loop, values } = animationOf(element);
    const wide = this.wideOf(slide, element);
    const name = JSON.stringify([element.src, paper, wide, wants, loop, values]);
    const drawn = this.kept.get(name) ?? this.make({ slide, element, paper, wide, wants });
    this.kept.set(name, drawn);
    return drawn;
  }

  /** How many pixels wide its pictures are: twice what is seen of them. */
  private wideOf(slide: Slide, element: Picture): number {
    const box = boxOf(this.theme, slide.layout, element);
    const seen = Math.max(0.1, 1 - (element.crop?.left ?? 0) - (element.crop?.right ?? 0));
    return Math.min(MOST_WIDE, Math.max(320, Math.round(((box?.w ?? 960) * 2) / seen)));
  }

  private async make(ask: { slide: Slide; element: Picture; paper: string; wide: number; wants: { steps: boolean; waits: boolean; film: boolean } }): Promise<Drawn | null> {
    const { slide, element, wants, wide } = ask;
    const opened = await this.open(element.src);
    this.job.signal?.throwIfAborted();
    if (!opened) return null;
    const { known } = opened;
    const { file, inputs } = playableOf(element, opened.file, opened.inputs);
    const changed = Object.keys(animationOf(element).values).length > 0;
    const { stillWithFonts, stillIsFresh, stillOf, stepsOf, withoutPaper, LIGHT } = this.animations;
    const theme = this.animations.lookOf(this.theme, ask.paper);
    const options = { theme, inputs, ...(this.job.signal && { signal: this.job.signal }) };
    const stem = `animation-pictures/${++this.made}`;
    const keep = async (what: string, url: string): Promise<string> => {
      const svg = svgIn(url, wants.film && known ? theme.background : null);
      const png = this.tools.png ? await rasterizeSvg(svg, wide, Math.round((wide * file.height) / file.width)) : null;
      return this.keep(`${stem}-${what}.${png ? "png" : "svg"}`, png ?? svg);
    };
    // What was drawn in the deck's colours has them already: light to light changes nothing.
    const own = async (what: string, inner: string): Promise<string> => keep(what, await stillWithFonts({ ...file, still: withoutPaper(inner) }, LIGHT));
    const say = (message: string): void => void this.warnings.push({ slide: slide.id, element: element.id, message });

    const alt = file.settings.description;
    const still = await keep("still", await stillWithFonts(file, theme));
    const plain: Drawn = { still, alt };
    // A still of other values, of an older program or made of pixels is drawn again; any other only needs the deck's colours.
    const again = changed || /<image\b/.test(file.still) || !(await stillIsFresh(opened.file));
    if (!again && !wants.steps && !wants.waits && !wants.film) return plain;
    if (!known) {
      if (wants.steps || wants.film || changed) say(`The animation “${file.settings.title}” has not been played on this computer yet, so the file has its picture. Play it once, then export again.`);
      return plain;
    }
    const out: Drawn = { ...plain };
    try {
      if (again) out.still = await own("still-here", (await stillOf(file, options)).still);
      if (wants.steps) {
        const steps: string[] = [];
        for (const [i, step] of (await stepsOf(file, options)).entries()) steps.push(await own(`step-${i + 1}`, step.svg));
        out.steps = steps;
      }
      if (wants.waits) out.waits = await own("waits", (await stillOf(file, { ...options, at: { step: 0, time: 0 } })).still);
      // An animation that plays through by itself has no steps to show, only its beginning and its still.
      if (wants.waits && !out.steps) out.steps = [out.still];
      if (wants.film) out.film = await this.film(file, options, stem, wide);
    } catch {
      this.job.signal?.throwIfAborted();
      say(`The animation “${file.settings.title}” could not be ${wants.film ? "filmed" : "drawn"}, so the file has its picture.`);
      return { still: out.still, alt };
    }
    return out;
  }

  private async film(file: AnimationFile, options: { theme: AnimationTheme; inputs: Record<string, string>; signal?: AbortSignal }, stem: string, wide: number): Promise<Film> {
    const { filmKinds, filmOf, stillOf } = this.animations;
    // The film of what goes on by itself ends where it would begin again, so it is made to go round.
    const loop = file.settings.loop ?? (await stillOf(file, options)).state.endless;
    const kind = (await filmKinds()).includes("mp4") ? "mp4" : "gif";
    const doing = `Making a film of “${file.settings.title}”`;
    const { blob, seconds } = await filmOf(file, {
      ...options,
      kind,
      ...(kind === "mp4" && { width: Math.min(FILM_WIDE, wide) }),
      onProgress: (part) => this.job.progress?.({ doing, done: Math.round(part * 100), total: 100 }),
    });
    const src = this.keep(`${stem}-film.${kind}`, new Uint8Array(await blob.arrayBuffer()));
    return { src, seconds, kind, loop };
  }
}

/** The deck with a picture, the pictures of the steps or a film in the place of each animation. A deck without any comes back as it is. */
export async function withAnimationPictures(deck: Deck, as: AnimationsAs, tools: StudioTools, job: ExportJob = {}): Promise<PicturedDeck> {
  const places = deck.slides.filter((slide) => tools.shown?.(slide) ?? true).flatMap((slide) => animationsIn(slide.elements).map((element) => ({ slide, element })));
  if (places.length === 0) return { deck, pictures: new Map(), warnings: [] };
  const studio = new Studio(await load(), deck.theme, as, tools, job);
  const drawn = new Map<string, Map<string, Drawn>>();
  // One after the other: each may run a program, and a film takes all there is.
  for (const [done, { slide, element }] of places.entries()) {
    job.signal?.throwIfAborted();
    job.progress?.({ doing: "Drawing the animations", done, total: places.length });
    const pictures = await studio.draw(slide, element);
    if (pictures) drawn.set(slide.id, (drawn.get(slide.id) ?? new Map<string, Drawn>()).set(element.id, pictures));
  }
  return { deck: deckOfPictures(deck, drawn), pictures: studio.pictures, warnings: studio.warnings };
}
