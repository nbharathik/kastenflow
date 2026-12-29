// The Slides page has a list in each of its sections, each one stop of the Tab key. The arrows go on from the last line of one to the first
// of the next, so that the page is one thing to the keyboard.

import type { KeyboardEvent } from "react";

import type { ListKeys } from "../../ui/useListKeys";

export type Leave = "up" | "down";

/** Whether this arrow leads out of a list of `count` rows in lines of `columns`, past its first or its last line. */
export function leaves(event: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">, at: number, count: number, columns = 1): Leave | null {
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return null;
  if (event.key === "ArrowUp" && at < columns) return "up";
  if (event.key === "ArrowDown" && Math.floor(Math.max(at, 0) / columns) >= Math.floor((count - 1) / columns)) return "down";
  return null;
}

/** Goes on in the list before or after the one with the focus. At either end of the page it stays. */
export function goOnIn(page: HTMLElement | null, to: Leave): void {
  const lists = [...(page?.querySelectorAll<HTMLElement>("[data-list-keys]") ?? [])];
  const here = lists.findIndex((list) => list.contains(document.activeElement));
  const next = here < 0 ? undefined : lists[here + (to === "down" ? 1 : -1)];
  next?.focus({ preventScroll: true });
  next?.querySelector("[data-current]")?.scrollIntoView({ block: "nearest" });
}

/** For a section's `onKeyDown`, before the list's own keys: an arrow past its end is the page's. */
export function leavingKey(event: KeyboardEvent, keys: ListKeys, ids: readonly string[], columns: number, onLeave: (to: Leave) => void): void {
  if (event.defaultPrevented || !(event.target as HTMLElement).hasAttribute("data-list-keys")) return;
  const to = leaves(event, ids.indexOf(keys.state.current ?? ""), ids.length, columns);
  if (!to) return;
  event.preventDefault();
  onLeave(to);
}
