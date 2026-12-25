// A thumbnail that keeps calm while its slide is written on: it is drawn again at the first change, then when the changes pause, and
// now and then while they go on. Drawing a full slide for every key would take time from the typing.

import { type JSX, useEffect, useLayoutEffect, useRef, useState } from "react";

import { SlideThumb, type SlideThumbProps } from "./SlideThumb.tsx";

/** Changes nearer to each other than this are one stretch of work. */
export const PAUSE = 250;
/** The longest a thumbnail stays behind while the work goes on. */
export const LONGEST = 1000;

/**
 * `value`, a little behind while it changes again and again. The first change after a pause is let through at once, so one step (an undo,
 * a paste) shows without a wait, and so is everything as soon as `at` is another: what else the value is drawn with has changed.
 */
export function useCalm<T>(value: T, at: unknown): T {
  const [drawn, setDrawn] = useState({ value, at });
  const changed = useRef(Number.NEGATIVE_INFINITY);
  const behind = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (drawn.value === value && drawn.at === at) {
      behind.current = null;
      return;
    }
    const now = performance.now();
    const quiet = now - changed.current > PAUSE;
    changed.current = now;
    if (quiet || drawn.at !== at) setDrawn({ value, at });
  }, [value, at, drawn]);
  useEffect(() => {
    if (drawn.value === value && drawn.at === at) return;
    behind.current ??= performance.now();
    const left = Math.max(0, Math.min(PAUSE, behind.current + LONGEST - performance.now()));
    const timer = setTimeout(() => setDrawn({ value, at }), left);
    return () => clearTimeout(timer);
  }, [value, at, drawn]);
  return drawn.at === at ? drawn.value : value;
}

/** The thumbnail of a slide that may be the one being worked on. */
export function CalmThumb(props: SlideThumbProps): JSX.Element {
  const slide = useCalm(props.slide, props.deck);
  return <SlideThumb {...props} slide={slide} />;
}
