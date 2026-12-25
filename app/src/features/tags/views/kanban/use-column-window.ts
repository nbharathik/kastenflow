// Draws only the cards of a long column that are in view and some around
// them, with an empty stretch in place of the others. Cards are of different
// heights: each is reckoned until it was drawn, then measured. When a card
// above the view turns out higher than reckoned, the column is scrolled by as
// much, so that nothing under the eyes moves.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { flushSync } from "react-dom";

import type { NoteMeta } from "../../../../lib/vault/types";
import type { ListKeys } from "../../../../ui/useListKeys";
import { offsets, rangeOf, type Range } from "./heights";

/** Up to this many cards, a column draws them all. */
export const WHOLE = 40;
/** Cards drawn beyond the view, above and below. */
const MORE = 8;
/** What a page that cannot be measured counts as. */
const SCREEN = 800;

export interface ColumnWindow {
  range: Range;
  /** The height of the cards above and below that are not drawn. */
  above: number;
  below: number;
}

export function useColumnWindow(scroller: RefObject<HTMLElement | null>, notes: readonly NoteMeta[], guess: (note: NoteMeta) => number, keys: ListKeys): ColumnWindow {
  const measured = useRef(new Map<string, number>());
  const [, measuredAgain] = useState(0);
  const [seenRange, setRange] = useState<Range | null>(null);
  const whole = notes.length <= WHOLE;
  // Reckoned once per card, not again for all when one comes or goes.
  const reckoned = useMemo(() => {
    const known = new WeakMap<NoteMeta, number>();
    return (note: NoteMeta) => {
      let height = known.get(note);
      if (height === undefined) known.set(note, (height = guess(note)));
      return height;
    };
  }, [guess]);
  const guesses = useMemo(() => (whole ? [] : notes.map(reckoned)), [whole, notes, reckoned]);
  const tops = whole ? null : offsets(notes.map((n, i) => measured.current.get(n.path) ?? guesses[i]!));
  // Until it was looked at, what fits on a screen by the reckoning.
  const range = seenRange ?? (tops ? rangeOf(tops, 0, window.innerHeight || SCREEN, MORE) : { from: 0, to: WHOLE });
  const latest = useRef({ notes, tops, range });
  useLayoutEffect(() => {
    latest.current = { notes, tops, range };
  });

  /** Looks at what is in view, and draws other cards only when it comes near the end of those drawn. */
  const look = useCallback(() => {
    const { tops, range } = latest.current;
    const el = scroller.current;
    if (!el || !tops) return;
    const box = el.getBoundingClientRect();
    const start = Math.max(0, -box.top);
    const seen = el.clientHeight > 0 ? Math.min(el.clientHeight, window.innerHeight - box.top) - start : SCREEN;
    const top = el.scrollTop + start;
    const near = rangeOf(tops, top, top + Math.max(0, seen), MORE / 2);
    if (near.from >= range.from && near.to <= range.to) return;
    const next = rangeOf(tops, top, top + Math.max(0, seen), MORE);
    // Scrolled faster than it is drawn: in this frame, so that no empty stretch shows.
    flushSync(() => setRange(next));
  }, [scroller]);

  useEffect(() => {
    if (whole) return;
    // The column scrolls, or the page around it.
    const onScroll = (event: Event) => {
      if (event.target instanceof Node && scroller.current && event.target.contains(scroller.current)) look();
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", look);
    const first = requestAnimationFrame(look);
    return () => {
      document.removeEventListener("scroll", onScroll, { capture: true });
      window.removeEventListener("resize", look);
      cancelAnimationFrame(first);
    };
  }, [whole, look, scroller]);

  const { from, to } = whole ? { from: 0, to: notes.length } : { from: Math.min(range.from, Math.max(0, notes.length - WHOLE)), to: Math.min(range.to, notes.length) };

  // What was drawn is measured, once for each drawing.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || !tops) return;
    let grown = 0;
    let changed = false;
    el.querySelectorAll<HTMLElement>("[data-flip]").forEach((slot, i) => {
      const height = slot.offsetHeight;
      const path = slot.dataset.flip!;
      const at = from + i;
      const was = tops[at + 1]! - tops[at]!;
      if (height === 0 || (measured.current.get(path) === height && was === height)) return;
      measured.current.set(path, height);
      changed ||= was !== height;
      if (tops[at + 1]! <= el.scrollTop) grown += height - was;
    });
    if (grown !== 0) el.scrollTop += grown;
    if (changed) measuredAgain((n) => n + 1);
  });

  // The keys go to a card that is not drawn yet.
  useEffect(() => {
    if (whole) return;
    const show = (id: string): boolean => {
      const at = latest.current.notes.findIndex((n) => n.path === id);
      if (at < 0) return false;
      const { tops, range } = latest.current;
      if (at >= range.from && at < range.to) return true;
      const next = { from: Math.max(0, at - MORE), to: at + MORE + 1 };
      const el = scroller.current;
      if (el && tops && el.clientHeight > 0) el.scrollTop = at < range.from ? tops[at]! : tops[at + 1]! - el.clientHeight;
      setRange(next);
      return true;
    };
    keys.windows.add(show);
    return () => void keys.windows.delete(show);
  }, [whole, keys, scroller]);

  const total = tops?.[notes.length] ?? 0;
  const [above, below] = tops ? [tops[from]!, total - tops[to]!] : [0, 0];
  return useMemo(() => ({ range: { from, to }, above, below }), [from, to, above, below]);
}
