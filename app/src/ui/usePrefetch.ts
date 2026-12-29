// Getting a thing ready just before it is asked for: after the pointer has
// rested on it for a moment, when the keyboard reaches it, and as it is
// pressed (a click comes a tenth of a second after its press). Moving over a
// list on the way to somewhere else fetches nothing, only a few run at once,
// and what is open already is never fetched again.

import { useEffect, useMemo, useRef } from "react";

/** How long the pointer rests on a thing before it is fetched. */
export const REST_MS = 60;
/** How many are fetched at once; more wait for nothing, they are skipped. */
const AT_ONCE = 3;
/** A thing fetched this lately is still ready. */
const FRESH_MS = 10_000;

type Load = (id: string) => unknown;

export interface Prefetcher {
  /** The pointer is on it, or the keyboard is. */
  rest(id: string): void;
  /** Gone before the moment was over. */
  leave(): void;
  /** Pressed: at once. */
  now(id: string): void;
}

/** `fresh`: for how long a thing fetched is taken as still ready; 0 where `load` knows that itself. */
export function createPrefetcher(load: Load, isOpen: (id: string) => boolean = () => false, fresh = FRESH_MS): Prefetcher {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = 0;
  const done = new Map<string, number>();
  const fetch = (id: string, always: boolean) => {
    const at = performance.now();
    if (isOpen(id) || at - (done.get(id) ?? -Infinity) < fresh) return;
    // A press is about to need it, so it does not wait for a place.
    if (running >= AT_ONCE && !always) return;
    done.set(id, at);
    if (done.size > 200) done.delete(done.keys().next().value!);
    running++;
    void Promise.resolve()
      .then(() => load(id))
      // Nobody asked for it yet: opening it will say what went wrong, and may try again.
      .catch(() => done.delete(id))
      .finally(() => running--);
  };
  return {
    rest(id) {
      clearTimeout(timer);
      timer = setTimeout(() => fetch(id, false), REST_MS);
    },
    leave: () => clearTimeout(timer),
    now(id) {
      clearTimeout(timer);
      fetch(id, true);
    },
  };
}

/** The handlers that fetch `id` ahead, for a button or link of its own. `open` is the thing already shown. (Rows of a RowList have this built in: `prefetch` in useListKeys.) */
export function usePrefetch(load: Load, open?: string | null) {
  const latest = useRef({ load, open });
  latest.current = { load, open };
  const prefetcher = useMemo(() => createPrefetcher((id) => latest.current.load(id), (id) => id === latest.current.open), []);
  useEffect(() => () => prefetcher.leave(), [prefetcher]);
  return (id: string) => ({
    onPointerEnter: () => prefetcher.rest(id),
    onPointerLeave: prefetcher.leave,
    onPointerDown: () => prefetcher.now(id),
    onFocus: () => prefetcher.rest(id),
    onBlur: prefetcher.leave,
  });
}
