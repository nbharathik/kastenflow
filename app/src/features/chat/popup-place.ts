// Where the mini chat stands and how large it is: one of the four corners of
// the pages' room, and a size the person drags. Kept in the
// browser's storage like the width of the chat at the side; what is stored is
// checked, since anything may be there.

export type Corner = "br" | "bl" | "tr" | "tl";

export interface PopupPlace {
  corner: Corner;
  width: number;
  height: number;
}

export interface Area {
  width: number;
  height: number;
}

export const POPUP = { width: 380, height: 560, minWidth: 320, minHeight: 320, maxWidth: 720, maxHeight: 1000 } as const;
/** From the mini chat, and from the AI button, to the edges of that room. */
export const GAP = 12;
/** How large the AI button is (ai-button.css), and what stays free between it and what stands over it. */
export const BUTTON = 32;
export const APART = 8;
/** The AI button with the room round it. */
export const OVER_BUTTON = GAP + BUTTON + APART;
/** The tabs and the pane's row stay free. */
export const UNDER_BARS = 84;
/** The row of tabs, where the window's own buttons are (`--bar-tabs`). */
const TABS = 36;
/** Narrower than this, it has the whole width, from the bottom. */
export const SHEET_BELOW = 440;
export const PLACE_KEY = "kasten.chat.popup";

const CORNERS: readonly Corner[] = ["br", "bl", "tr", "tl"];
const between = (n: number, min: number, max: number) => Math.round(Math.max(min, Math.min(max, n)));

export function readPlace(): PopupPlace {
  const usual: PopupPlace = { corner: "br", width: POPUP.width, height: POPUP.height };
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(PLACE_KEY) ?? "null");
    if (!saved || typeof saved !== "object") return usual;
    const { corner, width, height } = saved as Record<string, unknown>;
    return {
      corner: CORNERS.includes(corner as Corner) ? (corner as Corner) : usual.corner,
      width: typeof width === "number" && Number.isFinite(width) ? between(width, POPUP.minWidth, POPUP.maxWidth) : usual.width,
      height: typeof height === "number" && Number.isFinite(height) ? between(height, POPUP.minHeight, POPUP.maxHeight) : usual.height,
    };
  } catch {
    return usual;
  }
}

export function keepPlace(place: PopupPlace): void {
  try {
    localStorage.setItem(PLACE_KEY, JSON.stringify(place));
  } catch {
    // The place is a convenience.
  }
}

/** What the corner leaves free above and below the pop-up. */
export function edgesOf(corner: Corner, button: boolean): { top: number; bottom: number } {
  return { top: UNDER_BARS, bottom: corner === "br" && button ? OVER_BUTTON : GAP };
}

/** The largest and smallest the pop-up can be here; a small window comes before the least size. */
export function limitsIn(area: Area, corner: Corner, button: boolean): { maxWidth: number; maxHeight: number } {
  const { top, bottom } = edgesOf(corner, button);
  return {
    maxWidth: Math.min(POPUP.maxWidth, Math.max(0, area.width - GAP * 2)),
    // Under a low window's bars there would be too little: it may then reach up to the tabs.
    maxHeight: Math.min(POPUP.maxHeight, area.height - top - bottom >= POPUP.minHeight ? area.height - top - bottom : Math.max(0, area.height - TABS - bottom - 8)),
  };
}

/** The size it has here: what the person wants, as far as there is room. */
export function sizeIn(place: PopupPlace, area: Area, button: boolean): { width: number; height: number } {
  const { maxWidth, maxHeight } = limitsIn(area, place.corner, button);
  return { width: Math.min(place.width, maxWidth), height: Math.min(place.height, maxHeight) };
}

/** The corners beside this one, as the chat's menu names them. */
export function otherCorners(corner: Corner): { label: string; corner: Corner }[] {
  const [y, x] = [corner[0], corner[1]];
  return [
    { label: x === "r" ? "Move to the left" : "Move to the right", corner: `${y}${x === "r" ? "l" : "r"}` as Corner },
    { label: y === "b" ? "Move to the top" : "Move to the bottom", corner: `${y === "b" ? "t" : "b"}${x}` as Corner },
  ];
}

/** The corner a pop-up let go with its middle at `x`, `y` goes to. */
export function cornerAt(x: number, y: number, area: Area): Corner {
  return `${y < area.height / 2 ? "t" : "b"}${x < area.width / 2 ? "l" : "r"}` as Corner;
}

/** The size after its free edge or corner was moved by `dx`, `dy`. */
export function resized(from: PopupPlace, dx: number, dy: number, area: Area, button: boolean): PopupPlace {
  const { maxWidth, maxHeight } = limitsIn(area, from.corner, button);
  const wider = from.corner.endsWith("r") ? -dx : dx;
  const taller = from.corner.startsWith("b") ? -dy : dy;
  return {
    corner: from.corner,
    width: between(from.width + wider, Math.min(POPUP.minWidth, maxWidth), maxWidth),
    height: between(from.height + taller, Math.min(POPUP.minHeight, maxHeight), maxHeight),
  };
}
