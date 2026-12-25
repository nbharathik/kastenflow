// A component whose code loads when it is first needed, and which draws at once
// when that code is here. Until then `waiting` stands in its place.
//
// Not React's own `lazy` with a Suspense boundary: that shows the placeholder
// for a moment even for code fetched long ago, and once any placeholder was
// shown React holds back whatever comes next for up to 300 ms. This one is
// drawn in the frame after its code arrived.
//
// A fetch that fails goes to the boundary around it, as an error while drawing
// does; trying again there fetches again. A dialog, which has no boundary of
// its own, uses `laterPart` (later.tsx), which says so in a notice instead.

import { createElement, useEffect, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";

export interface LazyNow<P> {
  (props: P & { waiting?: ReactNode }): ReactNode;
  /** Fetches the code; many calls are one. */
  load(): Promise<unknown>;
  /** Whether it can be drawn at once. */
  ready(): boolean;
}

export function lazyNow<P extends object>(fetch: () => Promise<ComponentType<P>>): LazyNow<P> {
  let here: ComponentType<P> | null = null;
  let coming: Promise<ComponentType<P>> | null = null;
  const drawn = new Set<() => void>();
  const load = () =>
    (coming ??= fetch().then(
      (found) => {
        here = found;
        for (const draw of drawn) draw();
        return found;
      },
      (err: unknown) => {
        // The next try loads it again.
        coming = null;
        throw err;
      },
    ));
  const now = () => here;
  const subscribe = (draw: () => void) => {
    drawn.add(draw);
    return () => void drawn.delete(draw);
  };
  function Now({ waiting = null, ...props }: P & { waiting?: ReactNode }) {
    const View = useSyncExternalStore(subscribe, now);
    const [failed, setFailed] = useState<{ err: unknown } | null>(() => {
      // Asked for while drawing, a moment before the effect, which hears of a failure.
      if (!here) void load().catch(() => {});
      return null;
    });
    const missing = View === null;
    useEffect(() => {
      if (!missing) return;
      let gone = false;
      load().catch((err: unknown) => !gone && setFailed({ err }));
      return () => {
        gone = true;
      };
    }, [missing]);
    if (View) return createElement(View, props as unknown as P);
    if (failed) throw failed.err;
    return waiting;
  }
  return Object.assign(Now, { load, ready: () => here !== null });
}
