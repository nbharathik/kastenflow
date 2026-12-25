// A part of a view that few presses need: its code is fetched when the pointer
// or the focus comes near what opens it, so a press finds it there and it is
// drawn at once. A press that comes sooner shows `fallback` until then.

import { lazy, Suspense, useState, type ComponentType, type ReactNode } from "react";

export function onDemand<P extends object>(fetch: () => Promise<ComponentType<P>>): { Part: ComponentType<P & { fallback?: ReactNode }>; near(): void; load(): Promise<unknown> } {
  let ready: ComponentType<P> | null = null;
  const load = () => fetch().then((part) => ({ default: (ready = part) }));
  const Later = lazy(load) as unknown as ComponentType<P>;
  function Part({ fallback = null, ...rest }: P & { fallback?: ReactNode }) {
    // Settled once for each opening: another component halfway would start it anew.
    const [Now] = useState(() => ready);
    const props = rest as unknown as P;
    return Now ? (
      <Now {...props} />
    ) : (
      <Suspense fallback={fallback}>
        <Later {...props} />
      </Suspense>
    );
  }
  // A failed fetch is said when the part is really asked for.
  return { Part, load, near: () => void (ready ?? load().catch(() => {})) };
}
