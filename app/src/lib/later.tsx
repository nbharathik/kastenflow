// Code that is needed only after a press (a menu, a small panel, a field)
// loads after the window's start. It is fetched while the window rests
// (shell/lazy-views.tsx), and from then on it is drawn in the frame of the
// press, like code that was there from the start. Pressed before that, it is
// fetched at once. A fetch that fails is said, with a way to try again;
// the rest of the window goes on.
//
// Not React's `lazy`: that keeps a failure for good, and its first drawing
// always waits a moment, even with the code already there.

import { useEffect, useSyncExternalStore, type ComponentType, type ReactNode } from "react";

import { said } from "./said";

export interface Later<T> {
  /** The code, once it is there. */
  now(): T | null;
  fetch(): Promise<T>;
  /** The code for a component, drawn again when it comes; fetched at once where it is `wanted`. */
  useCode(wanted?: boolean): T | null;
}

const all: Later<unknown>[] = [];

/** Fetches everything that was put off, for a quiet moment (and for tests that press at once). */
export const fetchPutOff = (): Promise<unknown> => Promise.all(all.map((one) => one.fetch()));

/** `ahead: false`: not fetched in a quiet moment, only when it is needed (large, or seldom opened). */
export function later<T>(load: () => Promise<T>, { ahead = true }: { ahead?: boolean } = {}): Later<T> {
  let there: T | null = null;
  let coming: Promise<T> | null = null;
  const waiting = new Set<() => void>();
  const now = () => there;
  const fetch = () =>
    (coming ??= load().then(
      (code) => {
        there = code;
        for (const draw of waiting) draw();
        return code;
      },
      (err: unknown) => {
        // The next one who asks tries again.
        coming = null;
        throw err;
      },
    ));
  const subscribe = (draw: () => void) => {
    waiting.add(draw);
    return () => void waiting.delete(draw);
  };
  const ask = (): void => void fetch().catch(said("Could not load this part of the app", ask));
  const one: Later<T> = {
    now,
    fetch,
    useCode(wanted = true) {
      const code = useSyncExternalStore(subscribe, now);
      const missing = wanted && code === null;
      useEffect(() => {
        if (missing) ask();
      }, [missing]);
      return code;
    },
  };
  if (ahead) all.push(one);
  return one;
}

export interface LaterPart<P> {
  (props: P & { waiting?: ReactNode }): ReactNode;
  /** Fetches its code; many calls are one. */
  fetch(): Promise<ComponentType<P>>;
}

/** A component that loads later; until it is there, `waiting` stands in its place. */
export function laterPart<P extends object>(load: () => Promise<ComponentType<P>>, when?: { ahead?: boolean }): LaterPart<P> {
  const code = later(load, when);
  function Part({ waiting = null, ...props }: P & { waiting?: ReactNode }) {
    const Now = code.useCode();
    return Now ? <Now {...(props as unknown as P)} /> : waiting;
  }
  return Object.assign(Part, { fetch: code.fetch });
}
