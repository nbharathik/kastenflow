// What the pointer rests on. It crosses the slide all the time, and what it passes shows nothing.

import { useEffect, useState } from "react";

/** How long it rests before that brings anything, in ms: `--ks-rest` of the stylesheets. */
export const REST_MS = 200;

/** `id` once the pointer has rested on it; null before that, and at once as it goes on. */
export function useRested(id: string | null): string | null {
  const [rested, setRested] = useState<string | null>(null);
  useEffect(() => {
    if (id === null) return;
    const timer = setTimeout(() => setRested(id), REST_MS);
    return () => {
      clearTimeout(timer);
      setRested(null);
    };
  }, [id]);
  return rested === id ? id : null;
}
