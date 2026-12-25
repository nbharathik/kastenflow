// "Picture of an area": what the overlay in the page (`area-pick.ts`) hands
// over, which part of the tab's picture that is, and the capture made of it.

import type { Built } from "./capture.js";
import type { Tab } from "./env.js";
import type { Target } from "./model.js";
import { isWebPage } from "./page.js";

/** The box the person drew, in the page's own pixels, and how big the page's window is in the same. */
export interface Area {
  x: number;
  y: number;
  width: number;
  height: number;
  viewWidth: number;
  viewHeight: number;
}

/** What the overlay calls its message. */
export const AREA = "kasten-area";

/** The most the picture takes as text. The browser keeps about 5 MB for the extension, and other clips wait there too. */
export const MOST_PICTURE = 2_400_000;

/** The box in a message from the overlay, or null for any other message. */
export function areaIn(message: unknown): Area | null {
  if (!message || typeof message !== "object" || (message as { kind?: unknown }).kind !== AREA) return null;
  const { x, y, width, height, viewWidth, viewHeight } = message as Record<string, unknown>;
  const all = [x, y, width, height, viewWidth, viewHeight];
  if (!all.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  const area = { x, y, width, height, viewWidth, viewHeight } as Area;
  return area.width > 0 && area.height > 0 && area.viewWidth > 0 && area.viewHeight > 0 ? area : null;
}

/** The box in the pixels of the tab's picture. The picture is as wide as the window whatever the zoom and the screen, so
 * its own size says how many of its pixels one of the page's is. */
export function cutOf(area: Area, imageWidth: number, imageHeight: number): { x: number; y: number; width: number; height: number } {
  const across = imageWidth / area.viewWidth;
  const down = imageHeight / area.viewHeight;
  const within = (n: number, most: number): number => Math.min(Math.max(Math.round(n), 0), most);
  const x = within(area.x * across, imageWidth - 1);
  const y = within(area.y * down, imageHeight - 1);
  return {
    x,
    y,
    width: Math.max(1, within((area.x + area.width) * across, imageWidth) - x),
    height: Math.max(1, within((area.y + area.height) * down, imageHeight) - y),
  };
}

const two = (n: number): string => String(n).padStart(2, "0");
/** The day here, `YYYY-MM-DD`. */
export const dayOf = (now: Date): string => `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;

/** The capture of a picture (a PNG in base64) of the page in `tab`. One is a card, so what usually goes to a page goes to the inbox. */
export function buildPicture(png: string, tab: Tab | undefined, target: Target, now = new Date()): Built {
  if (!isWebPage(tab?.url)) throw new Error("Only pictures of web pages can be sent to KastenFlow.");
  return {
    request: { url: tab.url, title: (tab.title ?? "").trim().slice(0, 300), target: target.kind === "page" ? { kind: "inbox" } : target, png, day: dayOf(now) },
    kept: "picture",
    cut: false,
  };
}
