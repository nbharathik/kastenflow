import { lazy, useState, type ComponentType } from "react";

/**
 * A view whose code loads the first time it is shown, and which is drawn at once when the code is there already. React's own `lazy` takes a
 * turn even then, shows what stands in for the view, and keeps that up for 300 ms so that it does not flash.
 */
export function readyLazy<P extends object>(load: () => Promise<ComponentType<P>>): { View: ComponentType<P>; load(): Promise<void> } {
  let ready: ComponentType<P> | null = null;
  const fetch = async () => {
    ready = await load();
    return { default: ready };
  };
  const Waiting = lazy(fetch) as unknown as ComponentType<P>;
  function View(props: P) {
    // Held for as long as this one is mounted: going from the one to the other would start the view over.
    const [Shown] = useState(() => ready ?? Waiting);
    return <Shown {...props} />;
  }
  return { View, load: async () => void (await fetch()) };
}
