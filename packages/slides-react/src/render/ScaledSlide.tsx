// A slide at the width of the box it is in. A slide is drawn at one unit to one pixel (SlideView), so whatever shows one at another
// size has to scale it. This takes the deck's own shape, whatever that is, measures the width it is given, and scales what it holds
// to it, so that the whole slide is always there and nothing of it is cut off.

import type { Deck } from "@kasten-slides/wasm";
import { type CSSProperties, type JSX, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

export interface ScaledSlideProps {
  /** The deck's size, in slide units. */
  size: Deck["size"];
  /** The look of the frame (its width where it is not to fill its box, a border, a corner). Its shape is set here. */
  className?: string;
  /** What is drawn at the deck's size: the slide, and what lies over it. */
  children?: ReactNode;
}

export function ScaledSlide({ size, className, children }: ScaledSlideProps): JSX.Element {
  const frame = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const node = frame.current;
    if (!node) return;
    setWidth(node.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    // The observer's width has its fraction, which `clientWidth` rounds away: with that one a hairline of the frame shows beside the slide.
    // Drawn before the window is painted, so that the slide never stands in its new room at its old size.
    const watch = new ResizeObserver((entries) => flushSync(() => setWidth(entries?.[0]?.contentRect?.width ?? node.clientWidth)));
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  // In a box that has no width yet the slide is drawn at its own size, and scaled as soon as there is one.
  const scale = width > 0 ? width / size.w : 1;
  return (
    <div ref={frame} className={className} style={{ position: "relative", overflow: "hidden", aspectRatio: `${size.w} / ${size.h}`, "--ks-ratio": size.w / Math.max(size.h, 1) } as CSSProperties}>
      <div style={{ position: "absolute", left: 0, top: 0, width: size.w, height: size.h, transform: `scale(${scale})`, transformOrigin: "0 0" }}>{children}</div>
    </div>
  );
}
