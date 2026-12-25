// The size of the notes in the presenter's view: a choice of a few, kept on this computer.

import { useCallback, useState } from "react";

const SIZES = [12, 13, 14, 16, 18, 20, 24, 28, 32, 40, 48];
const USUAL = 20;
const KEY = "kasten-slides-presenter-notes-size";

function savedSize(): number {
  try {
    const stored = Number(localStorage.getItem(KEY));
    return SIZES.includes(stored) ? stored : USUAL;
  } catch {
    return USUAL;
  }
}

export function useNotesSize(): { size: number; resize(by: number | "reset"): void } {
  const [size, setSize] = useState(savedSize);
  const resize = useCallback((by: number | "reset") => {
    setSize((current) => {
      const next = by === "reset" ? USUAL : (SIZES[Math.min(Math.max(SIZES.indexOf(current) + by, 0), SIZES.length - 1)] ?? USUAL);
      try {
        localStorage.setItem(KEY, String(next));
      } catch {
        // The size is only not kept.
      }
      return next;
    });
  }, []);
  return { size, resize };
}
