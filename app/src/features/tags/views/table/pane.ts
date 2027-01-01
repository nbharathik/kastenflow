// What moves a table up and down: the table's own box, or, for one that
// stands in a page, the page, which scrolls it along with the text around it.
// Its header stays at the upper edge in both (ui/across.css).

import { scrollerOf } from "../../../../lib/use-window";
import { HEAD_HEIGHT } from "./context";

/** The box that scrolls the table up and down. One in a page says so itself (`data-in-page`). */
export function paneOf(table: HTMLElement): HTMLElement {
  return (table.hasAttribute("data-in-page") && scrollerOf(table)) || table;
}

/** Whether the header of a table in a page stays in sight, for which the engine needs timelines that follow the scrolling. */
const STAYS = typeof CSS !== "undefined" && CSS.supports?.("animation-timeline", "view()") === true;

/** How far down the table the pane's upper edge stands. Below 0 while the table begins further down in the pane. */
export function scrolledBy(table: HTMLElement, pane: HTMLElement): number {
  return pane === table ? table.scrollTop : pane.getBoundingClientRect().top - table.getBoundingClientRect().top;
}

/** Where on the screen the table's rows can be seen. */
export function rowsInSight(table: HTMLElement, pane: HTMLElement): { left: number; top: number; right: number; bottom: number } {
  const box = table.getBoundingClientRect();
  const edge = pane === table ? box.top : pane.getBoundingClientRect().top;
  return {
    left: box.left,
    top: STAYS ? Math.max(box.top, edge) + HEAD_HEIGHT : Math.max(box.top + HEAD_HEIGHT, edge),
    right: box.left + table.clientWidth,
    bottom: Math.min(box.top + table.clientHeight, edge + pane.clientHeight),
  };
}
