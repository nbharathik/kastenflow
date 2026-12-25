// A part that loads when it is first shown, or ahead of that. React holds back
// what comes after a loading state for 300 ms, even when the code was there
// all along; code that is here already is given at once, so nothing waits.

import { lazy, type ComponentType, type LazyExoticComponent } from "react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- as React's own `lazy` says it: any props.
type Part = ComponentType<any>;

const given = <T,>(value: T) => ({ then: (use: (value: T) => void) => use(value) }) as unknown as Promise<T>;

/** The part to draw, and what loads its code ahead of its first use. */
export function warmLazy<T extends Part>(load: () => Promise<T>): [LazyExoticComponent<T>, () => Promise<T>] {
  let here: T | null = null;
  const warm = async () => (here ??= await load());
  return [lazy(() => (here ? given({ default: here }) : warm().then((part) => ({ default: part })))), warm];
}
