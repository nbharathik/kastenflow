// The places of the living animations in the exported web page: for each animation of a slide one place over the slide's pictures, with
// the box, the turn, the crop and the mask of its picture. The page's script (html-living-boot.js) puts the frame in. What each shows at every
// step of the slide is worked out here, as plain data, so that the script only follows it.

import type { Deck, Element, Slide, Theme } from "@kasten-slides/wasm";
import type { JSX } from "react";

import { type Picture, animationOf, isAnimation, showingAt } from "../animation/use.ts";
import { stepsOf } from "../present/plan.ts";
import type { RenderCx } from "../render/context.ts";
import { ImageView } from "../render/elements/ImageView.tsx";
import { frameStyle, opacityOf } from "../render/frame.ts";
import { LivePicture, type LivePictureProps } from "../render/live-picture.ts";
import { stateOf } from "../render/visibility.ts";
import { boxOf, colorOf, layoutOf } from "../theme/index.ts";

/** What an animation shows at a step of its slide: it waits at its beginning, plays through, or plays a step of its own. */
export interface LivingStep {
  /** How opaque it is; 0 where the step hides it. */
  opacity: number;
  show: "waits" | "through" | number;
  /** No later click of the slide is its own. */
  last?: true;
}

export interface PlacedAnimation {
  element: Picture;
  /** For step 0 of the slide, step 1 and so on. */
  steps: LivingStep[];
}

/** The animations of a slide that live in a show, each with what it shows at every step. One that never starts by itself is a picture. */
export function livingOn(theme: Theme, slide: Slide): PlacedAnimation[] {
  const count = stepsOf(slide);
  const found: PlacedAnimation[] = [];
  const walk = (elements: readonly Element[], around: (step: number) => number): void => {
    for (const element of elements) {
      const opacity = (step: number): number => {
        // A slide without steps is drawn as it is styled.
        const state = stateOf(element, count > 0 ? step : undefined, false);
        return state === "hidden" ? 0 : around(step) * opacityOf(element, state, theme);
      };
      if (element.type === "group") walk(element.children, opacity);
      else if (isAnimation(element) && animationOf(element).start !== "never" && boxOf(theme, slide.layout, element)) {
        const steps = Array.from({ length: count + 1 }, (_, step): LivingStep => {
          const now = showingAt(element, step);
          if (now.kind === "step") return { opacity: opacity(step), show: now.step, ...(now.last ? { last: true as const } : {}) };
          return { opacity: opacity(step), show: now.kind === "through" ? "through" : "waits" };
        });
        found.push({ element, steps });
      }
    }
  };
  walk(slide.elements, () => 1);
  return found;
}

/** The colour behind a slide, which an animation's own paper takes. */
export const paperOf = (theme: Theme, slide: Slide): string => colorOf(theme, (slide.background ?? layoutOf(theme, slide.layout)?.background)?.color ?? "bg1");

/** What stands for the still in a place: the slide draws the still itself, so it is taken out of the markup again (`withoutStandIns`). */
const STAND_IN = "ks-none:";
export const withoutStandIns = (markup: string): string => markup.replaceAll(/<img\b[^>]*\ssrc="ks-none:"[^>]*>/g, "").replaceAll(/<link\b[^>]*"ks-none:"[^>]*>/g, "");

const Place = ({ element }: LivePictureProps): JSX.Element => <div className="ka ks-show-animation" data-ks-animation={element.id} />;

/** The places of the animations of a slide that live, over all its layers. */
export function LivingPlaces({ deck, slide, living }: { deck: Deck; slide: Slide; living: readonly PlacedAnimation[] }): JSX.Element | null {
  if (living.length === 0) return null;
  const { theme, size } = deck;
  const cx: RenderCx = { theme, layout: slide.layout, mode: "present", step: undefined, imageUrl: () => STAND_IN, fields: {}, size, paper: paperOf(theme, slide), master: false };
  return (
    <LivePicture.Provider value={Place}>
      <div className="ks-slide ks-show-animations" style={{ width: size.w, height: size.h }}>
        {living.map(({ element, steps }) => {
          const box = boxOf(theme, slide.layout, element);
          if (!box) return null;
          return (
            <div key={element.id} className="ks-show-animation-box" style={{ ...frameStyle(box, element, 1), opacity: steps[0]?.opacity ?? 1 }}>
              <ImageView element={element} box={box} cx={cx} hideText={false} />
            </div>
          );
        })}
      </div>
    </LivePicture.Provider>
  );
}

/** The rules of the places. The picture's border and shadow come with its frame: until that lives, they are the still's own. */
export const LIVING_CSS = [
  ".ks-show .ks-show-animations{position:absolute;left:0;top:0;pointer-events:none}",
  ".ks-show .ks-show-animation-box{transition:opacity var(--ks-slow,200ms) var(--ks-ease,ease)}",
  ".ks-show .ks-show-animation-box:not(:has([data-live])) .ks-image{visibility:hidden}",
  ".ks-show .ks-show-animation{position:relative;aspect-ratio:var(--ka-ratio,16/9);overflow:hidden}",
  ".ks-show .ks-show-animation iframe{position:absolute;left:0;top:0;max-width:none;max-height:none;transform-origin:0 0;color-scheme:normal;transition:none}",
  ".ks-show .ks-show-animation[data-live] iframe{pointer-events:auto}",
  ".ks-show.ks-show-laser-on .ks-show-animation iframe,.ks-show .reveal.overview .ks-show-animation iframe{pointer-events:none!important}",
  "@media (prefers-reduced-motion:reduce){.ks-show .ks-show-animation-box{transition:none}}",
].join("\n");
