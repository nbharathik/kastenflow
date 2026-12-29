// What the exported web page carries of a deck's animations: the stills in the deck's colours, which are all the picture data ever holds
// of them, and for each that may run here the work its frame is given. An animation is run once as the page is made, to know that it
// runs; one this computer was never allowed to run is not, and stays a picture. The package that does it is loaded with the first one.

import type { AnimationFile, StandaloneJob } from "@kasten-slides/animation";
import type { Deck, Slide } from "@kasten-slides/wasm";
import { picturePaths } from "@kasten-slides/wasm";

import { type Playable, playableOf } from "../animation/playable.ts";
import { animationFiles, animationOf, isAnimationPath } from "../animation/use.ts";
import type { OpenedAnimation } from "../editor/animation-host.ts";
import type { SlidesHost } from "../editor/host.ts";
import { colorOf } from "../theme/index.ts";
import { type LivingStep, type PlacedAnimation, livingOn, paperOf } from "./html-living.tsx";
import type { ExportJob } from "./job.ts";

type Host = Pick<SlidesHost, "imageUrl" | "readImage" | "animations">;

/** An animation of a slide as the page's data names it. */
export interface PageAnimation {
  /** The element's id. */
  id: string;
  title: string;
  /** Which of the page's jobs it is. */
  job: number;
  loop: boolean;
  steps: LivingStep[];
}

/** What the frames of the page are made from: the runner's text and the fonts are in the page once. */
export interface PageFrames {
  runner: string;
  fonts: StandaloneJob["load"]["fonts"];
  jobs: (Omit<StandaloneJob, "load"> & { load: Omit<StandaloneJob["load"], "fonts"> & { fonts: number[] } })[];
}

export interface DeckAnimations {
  /** The still of an animation's file on a slide, as the JSON the page holds it as; undefined for a file that cannot be read at all. */
  still(path: string, slide: Slide): Blob | undefined;
  /** The animations that live, by the slide's id: their places and their data. */
  placed: Map<string, PlacedAnimation[]>;
  data: Map<string, PageAnimation[]>;
  /** Null when none lives. */
  frames: PageFrames | null;
  /** The files that could not be read. */
  missing: string[];
  warnings: string[];
}

interface Opened {
  file: AnimationFile | null;
  /** The file without its program, for one that cannot be read as an animation. */
  bare: string | null;
  inputs: OpenedAnimation["inputs"];
  known: boolean;
  title: string;
}

const because = (error: unknown): string => (error instanceof Error && error.message ? `: ${error.message}` : ".");

/** The text of a file of the image store. */
async function textOf(host: Host, path: string): Promise<string> {
  if (host.readImage) {
    const bytes = await host.readImage(path);
    if (!bytes) throw new Error("The file is not there.");
    return new TextDecoder().decode(bytes);
  }
  const url = host.imageUrl(path);
  const response = url ? await fetch(url) : null;
  if (!response?.ok) throw new Error("The file is not there.");
  return response.text();
}

/** Reads the animations of the slides that are shown, or null when there are none: then nothing of this is loaded. */
export async function readAnimations(deck: Deck, slides: readonly Slide[], host: Host, job: ExportJob = {}, weigh?: (bytes: number) => void): Promise<DeckAnimations | null> {
  const { theme } = deck;
  // On the slides, and in what the theme draws behind them.
  const paths = [...new Set([...slides.flatMap((slide) => animationFiles([slide])), ...picturePaths({ ...deck, slides: [...slides] })])].filter(isAnimationPath);
  if (paths.length === 0) return null;
  const { readAnimation, stillWithFonts, themeFromDeck, standaloneJob, standaloneRunner } = await import("@kasten-slides/animation");
  const look = (paper: string) => themeFromDeck(theme.colors as unknown as Record<string, string>, { body: theme.fonts.body.family, heading: theme.fonts.heading.family }, paper);
  const warnings: string[] = [];
  const missing: string[] = [];
  const stills = new Map<string, Blob>();
  const opened = new Map<string, Opened>();

  const open = async (path: string): Promise<void> => {
    let text: string;
    let inputs: Opened["inputs"] = {};
    let known = false;
    try {
      if (host.animations) ({ text, inputs, known } = await host.animations.open(path));
      else text = await textOf(host, path);
    } catch {
      missing.push(path);
      return;
    }
    try {
      const file = readAnimation(text);
      opened.set(path, { file, bare: null, inputs, known, title: file.settings.title });
    } catch {
      // Its picture is shown as it is. The program, or what is left of one, does not go in the page.
      const bare = text.replaceAll(/<metadata\b[\s\S]*?(?:<\/metadata\s*>|$)/gi, "");
      if (!/<svg[\s>]/i.test(bare)) return void missing.push(path);
      warnings.push(`The animation ${path} cannot be read, so the page shows its picture.`);
      opened.set(path, { file: null, bare, inputs, known, title: path });
    }
  };
  const keep = async (path: string, paper: string): Promise<void> => {
    const one = opened.get(path);
    if (!one || stills.has(`${paper}\n${path}`)) return;
    const url = one.file ? await stillWithFonts(one.file, look(paper)) : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(one.bare ?? "")}`;
    weigh?.(url.length);
    const still = new Blob([`"${url}"`]);
    stills.set(`${paper}\n${path}`, still);
    if (!stills.has(path)) stills.set(path, still);
  };

  const frames: PageFrames = { runner: "", fonts: [], jobs: [] };
  const fontAt = new Map<string, number>();
  const jobAt = new Map<string, number | null>();
  /** Which job of the page an animation is, made when no other is the same; null when it does not run. */
  const jobOf = async (path: string, title: string, { file, inputs }: Playable, paper: string, values: Record<string, string>): Promise<number | null> => {
    const name = JSON.stringify([path, paper, Object.entries(values).sort()]);
    const made = jobAt.get(name);
    if (made !== undefined) return made;
    let at: number | null = null;
    try {
      const { words, load } = await standaloneJob(file, { theme: look(paper), inputs, hold: true, auto: false, loop: false, words: null, signal: job.signal });
      const fonts = load.fonts.map((font) => {
        const key = JSON.stringify([font.family, font.weight, font.style, font.range]);
        let place = fontAt.get(key);
        if (place === undefined) {
          place = frames.fonts.push(font) - 1;
          fontAt.set(key, place);
          weigh?.(font.data.length);
        }
        return place;
      });
      at = frames.jobs.push({ words, load: { ...load, fonts } }) - 1;
      weigh?.(JSON.stringify({ ...load, fonts: [] }).length);
    } catch (error) {
      job.signal?.throwIfAborted();
      warnings.push(`The animation “${title}” does not run, so the page shows its picture${because(error)}`);
    }
    jobAt.set(name, at);
    return at;
  };

  const placed = new Map<string, PlacedAnimation[]>();
  const data = new Map<string, PageAnimation[]>();
  const strange = new Set<string>();
  const total = paths.length + slides.length;
  let done = 0;
  const tick = (): void => {
    job.signal?.throwIfAborted();
    job.progress?.({ doing: "Reading the animations", done: done++, total });
  };
  for (const path of paths) {
    tick();
    await open(path);
  }
  // One after the other: each is run once, and many at a time would keep each other waiting.
  for (const slide of slides) {
    tick();
    const paper = paperOf(theme, slide);
    for (const path of animationFiles([slide])) await keep(path, paper);
    for (const one of livingOn(theme, slide)) {
      const { element, steps } = one;
      const from = opened.get(element.src);
      if (!from?.file) continue;
      if (!host.animations || !from.known) {
        strange.add(from.title);
        continue;
      }
      const playable = playableOf(element, from.file, from.inputs);
      const at = await jobOf(element.src, from.title, playable, paper, animationOf(element).values);
      if (at === null) continue;
      placed.set(slide.id, [...(placed.get(slide.id) ?? []), one]);
      data.set(slide.id, [...(data.get(slide.id) ?? []), { id: element.id, title: element.alt || from.title, job: at, loop: playable.file.settings.loop === true, steps }]);
    }
  }
  for (const path of paths) if (!stills.has(path)) await keep(path, colorOf(theme, "bg1"));
  if (host.animations) for (const title of strange) warnings.push(`The animation “${title}” has not been played on this computer yet, so the page shows its picture. Play it once and export again to have it live.`);
  else if (strange.size > 0) warnings.push("Animations cannot be played here, so the page shows their pictures.");

  if (frames.jobs.length > 0) {
    frames.runner = await standaloneRunner();
    weigh?.(frames.runner.length);
  }
  return {
    still: (path, slide) => stills.get(`${paperOf(theme, slide)}\n${path}`) ?? stills.get(path),
    placed,
    data,
    frames: frames.jobs.length > 0 ? frames : null,
    missing,
    warnings,
  };
}
