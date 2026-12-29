// Nothing moves under the hand: while the pointer or the keyboard is in a
// section, its rows keep their places, though their facts change. What is
// gone goes, what is new comes at the end, and the new order shows when the
// hand has left. What the person does here themselves shows at once (`moved`).

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type PointerEvent } from "react";

export interface OrderGroup {
  id: string;
  items: readonly string[];
}

/** `next` in the places `was` had. `there` says what still exists: that stays, though it no longer belongs in the list. */
export function holdOrder(was: readonly OrderGroup[], next: readonly OrderGroup[], there: (id: string) => boolean): OrderGroup[] {
  const known = new Set(was.flatMap((g) => g.items));
  const fresh = new Map(next.map((g) => [g.id, g.items.filter((id) => !known.has(id))]));
  const held = was.map((g) => ({ id: g.id, items: [...g.items.filter(there), ...(fresh.get(g.id) ?? [])] }));
  const names = new Set(was.map((g) => g.id));
  return [...held, ...next.flatMap((g) => (names.has(g.id) ? [] : [{ id: g.id, items: fresh.get(g.id)! }]))].filter((g) => g.items.length > 0);
}

const same = (a: readonly OrderGroup[], b: readonly OrderGroup[]) => a.length === b.length && a.every((g, i) => g.id === b[i]!.id && g.items.length === b[i]!.items.length && g.items.every((id, k) => id === b[i]!.items[k]));

/** A change the person made is awaited this long: writing it takes a moment. */
const MINE_MS = 4000;
/** After the hand has left, the order waits this long: crossing a gap is not leaving. */
const LEFT_MS = 150;

export interface Held {
  groups: readonly OrderGroup[];
  /** For the section's box. */
  box: { onPointerMove(event: PointerEvent): void; onPointerLeave(event: PointerEvent): void; onFocus(event: FocusEvent): void; onBlur(event: FocusEvent): void };
  /** The next new order is the person's own doing. */
  moved(): void;
}

/** `ask` names what the person asked to see (filter, sort, grouping): another one shows at once. */
export function useHeldOrder(next: readonly OrderGroup[], ask: string, there: (id: string) => boolean): Held {
  const [pointer, setPointer] = useState(false);
  const [keys, setKeys] = useState(false);
  const leaving = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mine = useRef(0);
  const last = useRef<{ ask: string; groups: readonly OrderGroup[]; next: readonly OrderGroup[] }>({ ask, groups: next, next });
  const inside = pointer || keys;

  const groups = useMemo(() => {
    const was = last.current;
    if (was.next === next && was.ask === ask && inside) return was.groups;
    if (!inside || was.ask !== ask) return next;
    if (performance.now() < mine.current && !same(was.next, next)) return next;
    const held = holdOrder(was.groups, next, there);
    return same(held, was.groups) ? was.groups : held;
  }, [next, ask, inside, there]);
  // Before the next key can come: later, the end of an older change would be taken for the end of the person's own.
  useLayoutEffect(() => {
    if (performance.now() < mine.current && !same(last.current.next, next)) mine.current = 0;
    last.current = { ask, groups, next };
  }, [ask, groups, next]);

  const stay = () => {
    if (leaving.current) clearTimeout(leaving.current);
    leaving.current = null;
  };
  useEffect(() => () => stay(), []);
  const box = useMemo<Held["box"]>(
    () => ({
      onPointerMove(event) {
        stay();
        if (event.pointerType !== "touch") setPointer(true);
      },
      onPointerLeave() {
        stay();
        leaving.current = setTimeout(() => setPointer(false), LEFT_MS);
      },
      onFocus: () => setKeys(true),
      onBlur(event) {
        // Another window coming to the front is not leaving.
        if (!event.currentTarget.contains(event.relatedTarget) && document.hasFocus()) setKeys(false);
      },
    }),
    [],
  );
  const moved = useCallback(() => void (mine.current = performance.now() + MINE_MS), []);
  return { groups, box, moved };
}
