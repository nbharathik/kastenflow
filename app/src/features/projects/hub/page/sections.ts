// The sections of the page as one run for the arrows: ↓ on the last row of
// one goes to the first of the next, ↑ on the first row back, and from the
// very first to the line at the top.

import { useEffect } from "react";

import type { ListKeys } from "../../../../ui/useListKeys";

/** The way out of a list that an arrow asks for, when the keys are at its end; null inside it. */
export function wayOut(keys: ListKeys, key: string): 1 | -1 | null {
  if (key !== "ArrowDown" && key !== "ArrowUp") return null;
  const { order, at } = keys.shape;
  const { current } = keys.state;
  if (current === null || order.length === 0) return null;
  const place = at.get(current) ?? 0;
  if (key === "ArrowDown") return place === order.length - 1 ? 1 : null;
  // Only headers above it: there is no row to go to.
  return order.slice(0, place).every((id) => keys.shape.heads.has(id) && !keys.shape.lanes[keys.shape.heads.get(id)!]!.folded) ? -1 : null;
}

/** Goes to the section `by` steps from the one `from` is in, at its near end; before the first is the filter. */
export function crossTo(root: HTMLElement, from: Element, by: 1 | -1): boolean {
  const sections = [...root.querySelectorAll<HTMLElement>("[data-section]")].filter((s) => s.querySelector("[data-list-keys], [data-hit]"));
  const at = sections.findIndex((s) => s.contains(from));
  const to = at < 0 ? (by === 1 ? 0 : -1) : at + by;
  if (to < 0) {
    const field = root.querySelector<HTMLInputElement>(".ui-search.is-main input");
    field?.focus();
    return field !== null;
  }
  const section = sections[to];
  if (!section) return false;
  const cards = section.querySelectorAll<HTMLElement>("[data-hit]");
  if (cards.length > 0) (by === 1 ? cards[0]! : cards[cards.length - 1]!).focus();
  else section.querySelector<HTMLElement>("[data-list-keys]")!.dispatchEvent(new CustomEvent("kasten-enter", { detail: by }));
  return true;
}

/** Lets `crossTo` put the keys on the list's first or last row. */
export function useEntered(keys: ListKeys): void {
  // After every drawing: a section comes and goes, and folds.
  useEffect(() => {
    const { el } = keys;
    if (!el) return;
    const enter = (event: Event) => {
      keys.focus();
      keys.byKeys(true);
      keys.press({ type: "go", to: (event as CustomEvent<number>).detail === 1 ? "first" : "last" });
    };
    el.addEventListener("kasten-enter", enter);
    return () => el.removeEventListener("kasten-enter", enter);
  });
}
