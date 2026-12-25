// A list that does not move under the hand. While the pointer or the keyboard
// is in a section, its rows keep their order: what a row says still changes at
// once, a row that is gone goes, and a new one stands at the end. As both have
// left, the order that waited is taken.
//
// `asked` names the question the list answers (the words typed, the filters,
// the order chosen). Another question is the person's own doing, so its answer
// comes in its own order at once, wherever the pointer is.

import { useCallback, useState } from "react";

/** `next` as it stands while the order is held: what was there keeps its place, what is new comes after it. */
export function heldOrder(before: readonly string[], next: readonly string[]): string[] {
  const there = new Set(next);
  const kept = before.filter((id) => there.has(id));
  const known = new Set(kept);
  return [...kept, ...next.filter((id) => !known.has(id))];
}

const same = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/** Tells `say` whether the pointer or the focus is in `section`, now and whenever that changes. Returns how to stop. */
export function watchHand(section: HTMLElement, say: (inside: boolean) => void): () => void {
  // The pointer may rest there already, as the section comes under it.
  let pointer = section.matches(":hover");
  let focus = section.contains(document.activeElement);
  const tell = () => say(pointer || focus);
  const heard = {
    pointerenter: () => (pointer = true),
    pointerleave: () => (pointer = false),
    focusin: () => (focus = true),
    // The focus that goes from one row to the next has not left.
    focusout: (event: Event) => (focus = section.contains((event as FocusEvent).relatedTarget as Node | null)),
  };
  const on = Object.entries(heard).map(([type, note]) => {
    const listen = (event: Event) => {
      note(event);
      tell();
    };
    section.addEventListener(type, listen);
    return () => section.removeEventListener(type, listen);
  });
  tell();
  return () => {
    for (const stop of on) stop();
    // A section that is not there has no hand in it.
    say(false);
  };
}

export interface CalmOrder<T> {
  /** The rows to show, in the order to show them in. The same array while nothing changed. */
  rows: readonly T[];
  /** For the section's element: `<section ref={section}>`. */
  section: (el: HTMLElement | null) => (() => void) | undefined;
  /** An order is waiting for the hand to leave. */
  waiting: boolean;
}

/** `list` as a section shows it: always what it says now, in an order that waits while the pointer or the keyboard is in the section. */
export function useCalmOrder<T>(list: readonly T[], idOf: (item: T) => string, asked = ""): CalmOrder<T> {
  const [held, setHeld] = useState(false);
  const byId = new Map(list.map((item) => [idOf(item), item]));
  const wanted = [...byId.keys()];
  const [shown, setShown] = useState({ ids: wanted, asked });
  const order = held && shown.asked === asked ? heldOrder(shown.ids, wanted) : wanted;
  const moved = !same(order, shown.ids);
  // Kept while drawing, so that no frame shows the order in between.
  if (moved || shown.asked !== asked) setShown({ ids: moved ? order : shown.ids, asked });
  const ids = moved ? order : shown.ids;

  const next = ids.flatMap((id) => (byId.has(id) ? [byId.get(id)!] : []));
  const [rows, setRows] = useState<readonly T[]>(next);
  const news = next.length !== rows.length || next.some((item, i) => item !== rows[i]);
  if (news) setRows(next);

  const section = useCallback((el: HTMLElement | null) => (el ? watchHand(el, setHeld) : undefined), []);
  return { rows: news ? next : rows, section, waiting: held && !same(ids, wanted) };
}
