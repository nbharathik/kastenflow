// A component whose code loads when it is first needed, and which draws at once
// when that code is here. React's own `lazy` always waits a moment, even for
// what was fetched long ago, and shows the placeholder for that moment.

import { createElement, lazy, useState, type ComponentType } from "react";

export interface LazyNow<P> {
  (props: P): React.ReactNode;
  /** Fetches the code; many calls are one. */
  load(): Promise<unknown>;
  /** Whether it can be drawn at once. */
  ready(): boolean;
}

export function lazyNow<P extends object>(fetch: () => Promise<ComponentType<P>>): LazyNow<P> {
  let here: ComponentType<P> | null = null;
  let coming: Promise<ComponentType<P>> | null = null;
  const load = () =>
    (coming ??= fetch().then(
      (found) => (here = found),
      (err: unknown) => {
        // The next try loads it again.
        coming = null;
        throw err;
      },
    ));
  const make = () => lazy(() => load().then((found) => ({ default: found })));
  let Waiting = make();
  function Now(props: P) {
    // Chosen once for each time it is mounted: changing it later would start the view again.
    const [View] = useState<ComponentType<P>>(() => {
      // One that failed stays failed in React's eyes: a new try needs a new one.
      if (!here && !coming) Waiting = make();
      return here ?? (Waiting as unknown as ComponentType<P>);
    });
    return createElement(View, props);
  }
  return Object.assign(Now, { load, ready: () => here !== null });
}
