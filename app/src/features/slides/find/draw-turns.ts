// Pictures of slides are drawn one in each frame, so a screen full of them never holds the window up.

import { useEffect, useState } from "react";

const waiting = new Set<() => void>();
let frame = 0;

function next(): void {
  frame = 0;
  const [first] = waiting;
  if (!first) return;
  waiting.delete(first);
  first();
  if (waiting.size > 0) frame = requestAnimationFrame(next);
}

/** True once it is this picture's turn, which it asks for while `wanted`. */
export function useDrawTurn(wanted: boolean): boolean {
  const [turn, setTurn] = useState(false);
  if (!wanted && turn) setTurn(false);
  useEffect(() => {
    if (!wanted) return;
    const mine = () => setTurn(true);
    waiting.add(mine);
    frame ||= requestAnimationFrame(next);
    return () => void waiting.delete(mine);
  }, [wanted]);
  return wanted && turn;
}
