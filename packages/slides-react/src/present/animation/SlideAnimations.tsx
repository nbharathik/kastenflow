// Gives the animations on a slide their life. It stands round the slide's drawing in the show and in the presenter's window; a slide
// without animations is drawn as it always was, and nothing that plays one is loaded.

import type { Slide } from "@kasten-slides/wasm";
import { type JSX, type ReactNode, lazy, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { animationOf, animationsIn, beginsAt, showingAt } from "../../animation/use.ts";
import { LaterPart } from "../../render/Boundary.tsx";
import { LivePicture, type LivePictureProps } from "../../render/live-picture.ts";
import type { AnimationChannel } from "./channel.ts";
import { LifeOfSlide, type SlideLife } from "./life.ts";

const LiveAnimation = lazy(async () => ({ default: (await import("./LiveAnimation.tsx")).LiveAnimation }));

/** So long the place of an animation that is about to play stays empty. After that its still is better than nothing. */
const GRACE_MS = 900;

const stillness = (): boolean =>
  document.documentElement.dataset.motion === "off" || (document.documentElement.dataset.motion !== "on" && typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);

/**
 * One animation, over its still. The still steps aside when the living one is there. One that is about to play from its beginning has it
 * step aside at once: the still shows its best moment, and would flash up before a beginning that is mostly empty.
 */
function Alive(props: LivePictureProps): JSX.Element | null {
  const life = useContext(LifeOfSlide);
  // Two slides may name their pictures alike: each has a life of its own.
  return life ? <AliveHere key={`${life.slideId}/${props.element.id}/${props.element.src}`} {...props} life={life} /> : null;
}

function AliveHere({ life, ...props }: LivePictureProps & { life: SlideLife }): JSX.Element {
  const box = useRef<HTMLSpanElement>(null);
  const [state, setState] = useState<"coming" | "there" | "still">("coming");
  const { element } = props;
  const begins = life.live && showingAt(element, life.step).kind !== "still" && life.step <= beginsAt(element);
  const [late, setLate] = useState(false);
  useEffect(() => {
    if (state !== "coming" || !life.live) return;
    const timer = setTimeout(() => setLate(true), GRACE_MS);
    return () => clearTimeout(timer);
  }, [state, life.live]);
  const aside = state === "there" || (state === "coming" && begins && !late && !stillness());
  useLayoutEffect(() => {
    const picture = box.current?.closest<HTMLElement>(".ks-image");
    picture?.toggleAttribute("data-live", aside);
    return () => picture?.removeAttribute("data-live");
  }, [aside]);
  const onThere = useCallback((there: boolean) => setState(there ? "there" : "still"), []);
  return (
    <>
      <span ref={box} hidden />
      <LaterPart on={[element.src]}>
        <LiveAnimation {...props} life={life} onThere={onThere} />
      </LaterPart>
    </>
  );
}

export interface SlideAnimationsProps {
  slide: Slide;
  step: number;
  live: boolean;
  channel: AnimationChannel | undefined;
  children: ReactNode;
}

export function SlideAnimations({ slide, step, live, channel, children }: SlideAnimationsProps): JSX.Element {
  const any = useMemo(() => animationsIn(slide.elements).length > 0, [slide]);
  const life = useMemo(() => (channel && any ? { slideId: slide.id, step, live, channel } : null), [channel, any, slide.id, step, live]);
  return (
    <LifeOfSlide.Provider value={life}>
      <LivePicture.Provider value={life ? Alive : null}>{children}</LivePicture.Provider>
    </LifeOfSlide.Provider>
  );
}

/** Whether a deck has animations that can be played again with a key. */
export const playsAgain = (slides: readonly Slide[]): boolean => slides.some((slide) => animationsIn(slide.elements).some((element) => animationOf(element).start !== "never"));
