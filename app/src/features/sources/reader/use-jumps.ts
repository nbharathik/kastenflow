// The way back after a jump: a link in the PDF, a chapter, a page typed. The
// place left is remembered, as a browser does it, and a small button offers
// it for a while.

import { useCallback, useEffect, useRef, useState } from "react";

interface Place {
  page: number;
  down: number;
}

const MOST = 50;
/** Jumps that follow each other this fast (arrows held in the page strip) are one. */
const ONE_MS = 1200;
const OFFER_MS = 15_000;

export interface Jumps {
  /** The page the button offers to go back to. */
  offer: number | null;
  /** Remembers where the view stands. Call it before going elsewhere. */
  leave(): void;
  /** Back to where the last jump began; false when there was none. */
  back(): boolean;
  hide(): boolean;
}

export function useJumps(path: string, place: () => Place, goBackTo: (place: Place) => void): Jumps {
  const stack = useRef<Place[]>([]);
  const last = useRef(0);
  const [offer, setOffer] = useState<number | null>(null);
  useEffect(() => {
    stack.current = [];
    setOffer(null);
  }, [path]);
  useEffect(() => {
    if (offer === null) return;
    const timer = setTimeout(() => setOffer(null), OFFER_MS);
    return () => clearTimeout(timer);
  }, [offer]);
  const leave = useCallback(() => {
    const now = performance.now();
    const follows = stack.current.length > 0 && now - last.current < ONE_MS;
    last.current = now;
    if (follows) return;
    const here = place();
    stack.current = [...stack.current.slice(1 - MOST), here];
    setOffer(here.page);
  }, [place]);
  const back = useCallback(() => {
    const to = stack.current.pop();
    if (!to) return false;
    last.current = 0;
    goBackTo(to);
    setOffer(stack.current.at(-1)?.page ?? null);
    return true;
  }, [goBackTo]);
  const hide = useCallback(() => {
    if (offer === null) return false;
    setOffer(null);
    return true;
  }, [offer]);
  return { offer, leave, back, hide };
}
