// The ring and the words at the place a step points to. A press anywhere, a
// key or a scroll takes them away; they never cover the place and never keep
// a press from it.

import "./start-here.css";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { stopShowing, useShown } from "./show-me";

const GAP = 12;
const EDGE = 8;

export default function ShowMe() {
  const { step, el } = useShown();
  const words = useRef<HTMLParagraphElement>(null);
  const [at, setAt] = useState<{ ring: DOMRect; left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    if (!el || !words.current) return;
    const place = () => {
      if (!el.isConnected) return stopShowing();
      // A page is taller than the window: its first lines are what is meant.
      const whole = el.getBoundingClientRect();
      const ring = whole.height > 120 ? new DOMRect(whole.x, whole.y, whole.width, 40) : whole;
      const box = words.current!.getBoundingClientRect();
      const beside = ring.right + GAP + box.width < window.innerWidth - EDGE && ring.width < 300;
      const left = beside ? ring.right + GAP : Math.max(EDGE, Math.min(ring.left, window.innerWidth - EDGE - box.width));
      const below = ring.bottom + GAP + box.height < window.innerHeight - EDGE;
      const top = beside ? Math.max(EDGE, Math.min(ring.top + ring.height / 2 - box.height / 2, window.innerHeight - EDGE - box.height)) : below ? ring.bottom + GAP : ring.top - GAP - box.height;
      setAt({ ring, left, top });
    };
    place();
    window.addEventListener("resize", place);
    // The view may still be settling as it opens.
    const settle = setTimeout(place, 300);
    return () => {
      window.removeEventListener("resize", place);
      clearTimeout(settle);
      setAt(null);
    };
  }, [el]);

  useEffect(() => {
    if (!step) return;
    const away = (event: Event) => {
      if (event instanceof KeyboardEvent && ["Shift", "Control", "Alt", "Meta"].includes(event.key)) return;
      stopShowing();
    };
    const kinds = ["pointerdown", "keydown", "wheel"] as const;
    for (const kind of kinds) document.addEventListener(kind, away, true);
    return () => {
      for (const kind of kinds) document.removeEventListener(kind, away, true);
    };
  }, [step]);

  if (!step || !el) return null;
  return createPortal(
    <>
      {at && <div className="kasten-show-ring" aria-hidden="true" style={{ left: at.ring.left - 4, top: at.ring.top - 4, width: at.ring.width + 8, height: at.ring.height + 8 }} />}
      <p ref={words} role="status" className="kasten-show-words" style={at ? { left: at.left, top: at.top } : { left: 0, top: 0, visibility: "hidden" }}>
        {step.say}
      </p>
    </>,
    document.body,
  );
}
