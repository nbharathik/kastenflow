// The still of an animation in the deck's colours and letters. The file's own still is drawn in plain ones on white paper; here it is
// given the theme's, once for each file and look, and kept. The package that does it is loaded with the first animation.

import type { Slide, Theme } from "@kasten-slides/wasm";
import { useEffect, useState, useSyncExternalStore } from "react";

import { animationFiles } from "../animation/use.ts";
import { colorOf } from "../theme/index.ts";

const made = new Map<string, string>();
const making = new Map<string, Promise<string | null>>();
/** So many are kept; the oldest go first. */
const MOST = 120;

/** How the text of a file is read, by its address, where a page may show the address as a picture and not read it (the app's own policy). */
const readers = new Map<string, () => Promise<string>>();
export const readStillWith = (url: string, read: () => Promise<string>): void => void readers.set(url, read);
const textOf = (url: string): Promise<string> => readers.get(url)?.() ?? fetch(url).then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))));

const nameOf = (url: string, theme: Theme, paper: string): string => [url, paper, ...Object.values(theme.colors), theme.fonts.heading.family, theme.fonts.body.family].join("|");

async function draw(name: string, url: string, theme: Theme, paper: string): Promise<string | null> {
  try {
    const [{ readAnimation, stillWithFonts }, { lookOf }, text] = await Promise.all([import("@kasten-slides/animation"), import("../animation/look.ts"), textOf(url)]);
    const still = await stillWithFonts(readAnimation(text), lookOf(theme, paper));
    if (made.size >= MOST) made.delete(made.keys().next().value as string);
    made.set(name, still);
    return still;
  } catch {
    // The file's own still is shown as it is.
    return null;
  }
}

function ask(url: string, theme: Theme, paper: string): Promise<string | null> {
  const name = nameOf(url, theme, paper);
  let on = making.get(name);
  if (!on) {
    on = draw(name, url, theme, paper).finally(() => making.delete(name));
    making.set(name, on);
  }
  return on;
}

const unchanging = () => () => {};

/** The address of the still in the deck's look; the file's own address when it cannot be made, and undefined while it is made.
 * Markup that is made once has it as it was given: what makes that hands in finished stills. */
export function useStill(url: string | undefined, theme: Theme, paper: string): string | undefined {
  const name = url === undefined ? "" : nameOf(url, theme, paper);
  const drawnAgain = useSyncExternalStore(unchanging, () => true, () => false);
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    if (url === undefined || made.has(name)) return;
    let gone = false;
    void ask(url, theme, paper).then(() => !gone && setSettled(name));
    return () => {
      gone = true;
    };
  }, [name]);
  if (url === undefined) return undefined;
  return made.get(name) ?? (settled === name || !drawnAgain ? url : undefined);
}

/** The still, when it has been made: for markup that is drawn once and cannot wait. */
export const stillNow = (url: string, theme: Theme, paper: string): string | undefined => made.get(nameOf(url, theme, paper));

/** Makes the stills of these slides ahead of time: what draws a slide only once (an export, a printout) waits for this first. */
export async function stillsFor(slides: readonly Slide[], theme: Theme, imageUrl: ((src: string) => string | undefined) | undefined, paperOf: (slide: Slide) => string = () => colorOf(theme, "bg1")): Promise<void> {
  await Promise.all(
    slides.flatMap((slide) =>
      animationFiles([slide]).map(async (src) => {
        const url = imageUrl ? imageUrl(src) : src;
        if (url && !made.has(nameOf(url, theme, paperOf(slide)))) await ask(url, theme, paperOf(slide));
      }),
    ),
  );
}

