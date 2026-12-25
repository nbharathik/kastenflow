// A picture that an export made from an animation names the file it came from (crates/slides-pptx/src/film.rs). When that file is still
// here, the animation takes its place again; when it is not, the picture stays and forgets the name.

import type { Element, Slide } from "@kasten-slides/wasm";

import { ANIMATION_KEY, type Picture, animationOf, beginsAt, isAnimationPath } from "../../animation/use.ts";
import type { AnimationHost } from "../animation-host.ts";

/** The field of a picture that names the animation it was made from. */
const FROM = "animationFile";

type Named = Picture & Record<string, unknown>;

const namedIn = (elements: readonly Element[]): Named[] => elements.flatMap((element) => (element.type === "group" ? namedIn(element.children) : element.type === "image" && FROM in element ? [element as Named] : []));

/** The steps a slide needs for an animation of its own to go through all of its steps. */
function stepsFor(element: Picture): number {
  const { start, steps } = animationOf(element);
  return start === "never" ? 0 : beginsAt(element) + Math.max(0, steps.length - 1);
}

/** The text of a deck that came from a file, with its animations in the place of their pictures where `animations` still has them. */
export async function withAnimationsAgain(deckText: string, animations: Pick<AnimationHost, "open"> | undefined): Promise<string> {
  if (!deckText.includes(`"${FROM}"`)) return deckText;
  const deck = JSON.parse(deckText) as { slides: Slide[] };
  for (const slide of deck.slides) {
    for (const element of namedIn(slide.elements)) {
      const from = element[FROM];
      const here = typeof from === "string" && isAnimationPath(from) && (await animations?.open(from).then(() => true, () => false)) === true;
      delete element[FROM];
      if (here) {
        element.src = from;
        slide.steps = Math.max(slide.steps ?? 0, stepsFor(element));
      } else {
        delete element[ANIMATION_KEY];
      }
    }
  }
  return JSON.stringify(deck);
}
