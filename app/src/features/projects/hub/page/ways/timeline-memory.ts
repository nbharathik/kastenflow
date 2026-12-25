// The scale the timeline of projects was last seen at, for each vault. In
// this window's storage: a convenience, as the rest of the page's choices.

import { scaleOf, type Scale } from "../../../../tags/views/timeline/layout";

const KEY = "kasten.projects-timeline";

function all(): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const readScale = (vault: string): Scale => scaleOf(all()[vault]);

export function keepScale(vault: string, scale: Scale): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...all(), [vault]: scale }));
  } catch {
    // It lasts until the window closes.
  }
}
