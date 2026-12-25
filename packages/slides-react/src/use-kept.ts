// What a view makes and must free, and must still have after it was hidden: a document engine with its undo, a PDF, a lease on a board.
//
// A host keeps recent tabs ready by hiding them (React's <Activity>). Hiding a view cleans up every one of its effects, as closing it does,
// but keeps its state, refs and memos; showing it runs the effects again over what was kept. So a thing that is held in state and freed by
// an effect's cleanup comes back freed. The rule: what an effect frees, that same effect makes. What has to last while the view is only
// hidden (undo, unsaved words, a place in a file) is held by `useKept`, which frees it when the view is really gone. What is held must not
// reach its elements through refs then: they stay in the page, but React empties the refs to them until the view is shown.

import { type DependencyList, useEffect, useInsertionEffect, useRef, useState } from "react";

/**
 * Calls `run` once the view is really gone: closed, or dropped while it was hidden. Never when it is only hidden.
 *
 * It is told by an insertion effect, the one kind React cleans up only when the view is taken away (`use-kept.test.tsx` holds React to that).
 */
export function useGone(run: () => void): void {
  const latest = useRef(run);
  const shown = useRef(false);
  const gone = useRef(false);
  useInsertionEffect(() => {
    latest.current = run;
  });
  useInsertionEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      // A view that is shown has its other effects cleaned up right after this, and the one below runs with them. One that was hidden had
      // them cleaned up when it was hidden, so nothing else will come by.
      if (!shown.current) queueMicrotask(() => gone.current && latest.current());
    };
  }, []);
  useEffect(() => {
    shown.current = true;
    return () => {
      shown.current = false;
      if (gone.current) latest.current();
    };
  }, []);
}

interface Held<T> {
  value: T;
  deps: DependencyList;
  free(value: T): void;
}

const same = (a: DependencyList, b: DependencyList) => a.length === b.length && a.every((value, i) => Object.is(value, b[i]));

/**
 * For an effect that sets a view up (scrolls to a place, takes the focus, empties a list): whether what it runs for is news. It is not when the
 * effect only runs again because the view is shown again, and then the view is to be left as the person had it. Asked once in each run, with
 * what the effect goes by.
 */
export function useNews(): (...what: readonly unknown[]) => boolean {
  const last = useRef<readonly unknown[] | null>(null);
  return useRef((...what: readonly unknown[]): boolean => {
    const news = last.current === null || !same(last.current, what);
    last.current = what;
    return news;
  }).current;
}

/**
 * Something the view makes and must free, kept while the view is only hidden. Null until it is made, and from the moment `deps` name another.
 *
 * `make` runs once the view is drawn, never while it is being drawn (React may throw a drawing away). `free` runs when `deps` change and when
 * the view is really gone. A view shown again keeps what it has; if that is missing, or `works` says it is no use any more, it is made again.
 */
export function useKept<T>(make: () => T, free: (value: T) => void, deps: DependencyList, works: (value: T) => boolean = () => true): T | null {
  const [made, setMade] = useState<Held<T> | null>(null);
  const held = useRef<Held<T> | null>(null);
  const drop = () => {
    const last = held.current;
    held.current = null;
    last?.free(last.value);
  };
  useEffect(() => {
    const now = held.current;
    if (now && same(now.deps, deps) && works(now.value)) return;
    drop();
    held.current = { value: make(), deps, free };
    setMade(held.current);
  }, deps);
  useGone(drop);
  return made && same(made.deps, deps) && works(made.value) ? made.value : null;
}
