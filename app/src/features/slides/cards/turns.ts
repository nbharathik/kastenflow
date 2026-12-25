// Turns for the cards that come into view together. A slide drawn, or a deck read, takes a part of a frame; a dozen in one go would hold
// up the scrolling. So a few go in each frame, in the order they asked, and those with nothing at all to show go first.

import { startTransition, useEffect, useState } from "react";

const EACH_FRAME = 2;

const first = new Set<() => void>();
const later = new Set<() => void>();
let frame = 0;

function go(): void {
  frame = 0;
  for (let n = 0; n < EACH_FRAME; n++) {
    const line = first.size > 0 ? first : later;
    const [run] = line;
    if (!run) return;
    line.delete(run);
    run();
  }
  if (first.size + later.size > 0) frame = requestAnimationFrame(go);
}

/** Calls `run` when its turn comes; the answer takes it back. */
export function takeTurn(run: () => void, canWait = false): () => void {
  const line = canWait ? later : first;
  line.add(run);
  frame ||= requestAnimationFrame(go);
  return () => void line.delete(run);
}

/** True from the turn on, once `wanted`. It stays true: what was drawn or read once is not taken away for others. */
export function useTurn(wanted: boolean, canWait: boolean): boolean {
  const [had, setHad] = useState(false);
  useEffect(() => {
    if (wanted && !had) return takeTurn(() => startTransition(() => setHad(true)), canWait);
    return undefined;
  }, [wanted, had, canWait]);
  return had;
}
