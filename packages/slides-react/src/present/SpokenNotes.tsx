// The notes as they are read from while speaking. Where they have `[click]` in them, the part before it is what is said before that click:
// once the click has come it is dimmed, and the part to say now is brought into view. They scroll by themselves only when that was asked
// for: at the pace of a steady speaker, from the top of each slide, and they wait while a hand is on them.

import { type JSX, useEffect, useMemo, useRef } from "react";

import { Notes, clickParts } from "./notes.tsx";
import { STEADY_WPM, wordsIn } from "./rehearsal-pace.ts";

/** The scroll waits this long at the top of a slide, and after a hand was on it. */
const WAIT_MS = 2500;

/** Scrolls a box slowly to its end while `on`; begins again at the top when `slide` changes. */
function useSlowScroll(box: React.RefObject<HTMLElement | null>, on: boolean, slide: string | null, words: number): void {
  useEffect(() => {
    const el = box.current;
    if (!on || !el || words === 0) return;
    let frame = 0;
    let last = performance.now();
    let from = last + WAIT_MS;
    let at = el.scrollTop;
    const speed = el.scrollHeight / ((words / STEADY_WPM) * 60_000);
    const hold = () => {
      from = performance.now() + WAIT_MS;
    };
    const tick = (now: number) => {
      if (now < from) at = el.scrollTop;
      else {
        at += speed * (now - last);
        el.scrollTop = at;
      }
      last = now;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    const hands = ["wheel", "pointerdown", "touchmove"] as const;
    for (const name of hands) el.addEventListener(name, hold, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      for (const name of hands) el.removeEventListener(name, hold);
    };
  }, [box, on, slide, words]);
}

export interface SpokenNotesProps {
  notes: string | undefined;
  slide: string | null;
  /** The clicks of the slide that have come. */
  step: number;
  /** The size of their type, in pixels. */
  size: number;
  scrolling: boolean;
}

export function SpokenNotes({ notes = "", slide, step, size, scrolling }: SpokenNotesProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const parts = useMemo(() => clickParts(notes), [notes]);
  const words = useMemo(() => wordsIn(notes), [notes]);
  const now = Math.min(step, parts.length - 1);
  // Another slide begins at the top of its notes.
  useEffect(() => {
    if (box.current) box.current.scrollTop = 0;
  }, [slide]);
  useEffect(() => {
    if (now > 0) box.current?.children[now]?.scrollIntoView?.({ block: "nearest" });
  }, [now, slide]);
  useSlowScroll(box, scrolling, slide, words);
  return (
    <div ref={box} className="ks-pv-notes-text" style={{ fontSize: size }} tabIndex={-1}>
      {notes.trim() === "" ? (
        <p className="ks-pv-none">No notes on this slide.</p>
      ) : (
        parts.map((part, i) => (
          <div key={i} className="ks-pv-notes-part" data-said={i < now || undefined}>
            <Notes markdown={part} />
          </div>
        ))
      )}
    </div>
  );
}
