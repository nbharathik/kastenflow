// The slide that is on the audience's screen, large, at the step it is at: with its videos, the ink and the pointer, a picture that was
// opened on it, and the part of it that is shown larger.

import type { Deck } from "@kasten-slides/wasm";
import { type JSX, type PointerEvent, lazy, useLayoutEffect, useRef, useState } from "react";

import type { AnimationLink } from "./animation/channel.ts";
import { SlideAnimations } from "./animation/SlideAnimations.tsx";
import { LaterPart, SlideBoundary } from "../render/Boundary.tsx";
import { SlideView } from "../render/index.ts";
import type { ImageUrl } from "../render/index.ts";
import type { LaserAt } from "./ink/model.ts";
import type { InkStore } from "./ink/store.ts";
import { LazyLiveLayer } from "./LazyLiveLayer.tsx";
import { dragged, magnifiedStyle } from "./magnify.ts";
import type { MediaChannel } from "./media.ts";
import { type Mirror, mirrorHandlers, pictureHandlers, placeOf } from "./mirror.ts";
import type { Plan, Spot } from "./plan.ts";
import { Fit } from "./presenter-layout/Fit.tsx";

const InkLayer = lazy(async () => ({ default: (await import("./ink/InkLayer.tsx")).InkLayer }));
const Zoomed = lazy(async () => ({ default: (await import("./SlidePicker.tsx")).Zoomed }));

export interface SlideNowProps {
  deck: Deck;
  plan: Plan;
  spot: Spot | null;
  imageUrl: ImageUrl;
  ink?: InkStore | undefined;
  media?: MediaChannel | undefined;
  /** The slide's animations, which move here as they do in front of the audience. */
  animations?: AnimationLink | undefined;
  mirror?: Mirror | undefined;
  /** The pen or the laser has the pointer. */
  inHand(): boolean;
  /** The element id of the picture that is up large, or null. */
  zoomed: string | null;
  onZoom?: ((element: string | null) => void) | undefined;
  /** The place the slide is shown larger round, or null. */
  magnified: LaserAt | null;
  onMagnify?: ((at: LaserAt | null) => void) | undefined;
  /** Where the pointer was last on the slide, for what is to be shown larger. */
  onPlace(at: LaserAt): void;
}

/** A drag of the larger slide: where it was taken, and the place it was shown round then. */
interface Drag {
  x: number;
  y: number;
  from: LaserAt;
  moved: boolean;
}

export function SlideNow({ deck, plan, spot, imageUrl, ink, media, animations, mirror, inHand, zoomed, onZoom, magnified, onMagnify, onPlace }: SlideNowProps): JSX.Element {
  const box = useRef<HTMLElement>(null);
  const drag = useRef<Drag | null>(null);
  const slide = spot?.slide.id ?? null;
  // The picture the show has up large, as this view draws it.
  const [picture, setPicture] = useState<{ src: string; alt: string } | null>(null);
  useLayoutEffect(() => {
    const found = zoomed === null ? null : box.current?.querySelector<HTMLImageElement>(`[data-el="${CSS.escape(zoomed)}"] img.ks-image-pic`);
    setPicture(found ? { src: found.currentSrc || found.src, alt: found.alt } : null);
  }, [zoomed]);
  const mouse = mirror && slide !== null ? mirrorHandlers(mirror, slide, inHand) : null;
  const larger = magnified !== null && magnified.slide === slide ? magnified : null;

  const down = (event: PointerEvent<HTMLElement>): void => {
    if (!larger || event.button !== 0 || inHand()) return;
    drag.current = { x: event.clientX, y: event.clientY, from: larger, moved: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const over = (event: PointerEvent<HTMLElement>): void => {
    if (slide === null) return;
    const at = placeOf(event, slide);
    if (at) onPlace(at);
    const held = drag.current;
    const frame = event.currentTarget.parentElement?.getBoundingClientRect();
    if (held && frame && frame.width > 0) {
      const [dx, dy] = [event.clientX - held.x, event.clientY - held.y];
      held.moved ||= Math.hypot(dx, dy) > 4;
      if (held.moved) onMagnify?.(dragged(held.from, dx / frame.width, dy / frame.height));
      return;
    }
    mouse?.onPointerMove(event);
  };
  return (
    <section key="now" ref={box} className="ks-pv-now" aria-label="Slide now">
      <Fit deck={deck}>
        {spot ? (
          <SlideBoundary size={deck.size} on={[spot.slide, spot.step]}>
            <div
              className="ks-show-slide"
              data-larger={larger ? true : undefined}
              style={{ width: deck.size.w, height: deck.size.h, ...(larger ? magnifiedStyle(larger) : {}) }}
              onPointerDown={down}
              onPointerMove={over}
              onPointerUp={() => {
                // Held a moment longer, so that the click that ends a drag is not a click on the slide.
                if (drag.current?.moved) setTimeout(() => (drag.current = null), 0);
                else drag.current = null;
              }}
              onPointerCancel={() => (drag.current = null)}
              {...(mouse ? { onPointerLeave: mouse.onPointerLeave } : {})}
              onClickCapture={(event) => {
                if (drag.current?.moved) event.stopPropagation();
                else mouse?.onClickCapture(event);
              }}
            >
              <SlideAnimations slide={spot.slide} step={spot.step} live channel={animations?.channel}>
                <SlideView deck={deck} slide={spot.slide} number={plan.numbers.get(spot.slide.id) ?? 0} count={plan.count} step={spot.steps > 0 ? spot.step : undefined} mode="present" imageUrl={imageUrl} />
              </SlideAnimations>
              {media ? <LazyLiveLayer deck={deck} slide={spot.slide} step={spot.step} imageUrl={imageUrl} media={media} /> : null}
              {ink ? (
                <LaterPart on={[slide]}>
                  <InkLayer store={ink} aspect={deck.size.h / deck.size.w} />
                </LaterPart>
              ) : null}
            </div>
          </SlideBoundary>
        ) : null}
      </Fit>
      {picture ? (
        <LaterPart on={[zoomed]}>
          <Zoomed src={picture.src} alt={picture.alt} onClose={() => onZoom?.(null)} pointing={mirror && slide !== null ? pictureHandlers(mirror, slide) : undefined} />
        </LaterPart>
      ) : null}
    </section>
  );
}
