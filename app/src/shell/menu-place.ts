// Where a menu goes: beside its button, or at the pointer, always inside the
// window and never taller than the room there is, so a long one scrolls by
// itself. Pure arithmetic, so it can be tested without a layout.

/** Room kept between a menu and its button, and the window's edges. */
export const GAP = 4;
export const EDGE = 8;
/** With less room than this both below and above its button, a menu uses the window's whole height and may cover the button. */
const LEAST = 180;

export interface MenuSpot {
  left: number;
  top: number;
  maxHeight: number;
}

type Box = Pick<DOMRect, "left" | "right" | "top" | "bottom">;
type Size = Pick<DOMRect, "width" | "height">;

const within = (left: number, width: number, view: Size) => Math.max(EDGE, Math.min(left, view.width - EDGE - width));

/** Below the button where the menu fits, else above it, else on the side with more room. */
export function besideButton(button: Box, menu: Size, view: Size, align: "left" | "right"): MenuSpot {
  const left = within(align === "right" ? button.right - menu.width : button.left, menu.width, view);
  const below = view.height - EDGE - (button.bottom + GAP);
  const above = button.top - GAP - EDGE;
  if (menu.height <= below) return { left, top: button.bottom + GAP, maxHeight: below };
  if (menu.height <= above) return { left, top: button.top - GAP - menu.height, maxHeight: above };
  const room = Math.max(below, above);
  if (room < LEAST) return atPoint({ x: left, y: EDGE }, menu, view);
  return { left, top: below >= above ? button.bottom + GAP : EDGE, maxHeight: room };
}

/** At a point, moved up or to the left where there is no room. */
export function atPoint(point: { x: number; y: number }, menu: Size, view: Size): MenuSpot {
  const maxHeight = Math.max(0, view.height - 2 * EDGE);
  return { left: within(point.x, menu.width, view), top: Math.max(EDGE, Math.min(point.y, view.height - EDGE - Math.min(menu.height, maxHeight))), maxHeight };
}

/** To the right of the row that opens it, or to its left where there is no room, with its first entry level with the row. */
export function besideRow(row: Box, menu: Size, view: Size): MenuSpot {
  const right = row.right + 2;
  const left = right + menu.width > view.width - EDGE ? Math.max(EDGE, row.left - 2 - menu.width) : right;
  return { ...atPoint({ x: left, y: row.top }, menu, view), left };
}

/** Where a pop-up drawn under its button starts, counted from the button's left
 * edge, so that it stays inside the pane it is in: a pane cuts off what leaves
 * it, and the sidebar lies over it. */
export function inPane(buttonLeft: number, width: number, pane: Pick<DOMRect, "left" | "right"> | undefined, view: Size): { left: number; maxWidth: number } {
  const known = pane !== undefined && pane.right > pane.left;
  const from = Math.max(known ? pane.left : 0, 0) + EDGE;
  const to = Math.min(known ? pane.right : view.width, view.width) - EDGE;
  const room = Math.max(0, to - from);
  return { left: Math.max(from, Math.min(buttonLeft, to - Math.min(width, room))) - buttonLeft, maxWidth: room };
}

export const windowSize = (): Size => ({ width: window.innerWidth, height: window.innerHeight });

/** A menu's own size, without the limit it had before. As it is laid out, not
 * as it is drawn: it is measured while it still grows in from a little smaller. */
export function naturalSize(menu: HTMLElement): Size {
  const { maxHeight } = menu.style;
  menu.style.maxHeight = "none";
  const { offsetWidth: width, offsetHeight: height } = menu;
  menu.style.maxHeight = maxHeight;
  return { width, height };
}
