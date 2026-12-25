// What is on each day, kept as it was where nothing on that day changed: the
// lists are made anew whenever a note or a to-do is written, and only the
// days that differ are drawn again.

import { useMemo, useState } from "react";

type Days<T> = ReadonlyMap<string, T[]>;

const alike = (a: object, b: object): boolean => {
  if (a === b) return true;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => Object.is(a[key as keyof typeof a], b[key as keyof typeof b]));
};

/** `next` with the lists of `before` where they say the same; `before` itself when all of them do. */
export function steady<T extends object>(before: Days<T>, next: Days<T>): Days<T> {
  if (before === next) return before;
  let changed = before.size !== next.size;
  const out = new Map<string, T[]>();
  for (const [day, list] of next) {
    const was = before.get(day);
    const same = was !== undefined && was.length === list.length && was.every((one, i) => alike(one, list[i]!));
    if (!same) changed = true;
    out.set(day, same ? was : list);
  }
  return changed ? out : before;
}

export function useSteady<T extends object>(next: Days<T>): Days<T> {
  const [kept, setKept] = useState(next);
  const now = useMemo(() => steady(kept, next), [kept, next]);
  if (now !== kept) setKept(now);
  return now;
}
