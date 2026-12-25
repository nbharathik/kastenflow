// Where a page opens when it is clicked plainly: the values of the `opens` key
// a page or a project can carry in its frontmatter (opens-in.ts) and of the
// defaults in Settings. Plain data, so preferences and pages can both use it.

export const OPENS = ["here", "tab", "right", "peek-side", "peek-center", "stack"] as const;

export type Opens = (typeof OPENS)[number];

export const isOpens = (value: unknown): value is Opens => typeof value === "string" && (OPENS as readonly string[]).includes(value);

/** The ways offered, in this order. The side stack is kept for the pages that say it. */
export const OPENS_OFFERED: readonly Opens[] = ["here", "peek-side", "peek-center", "right", "tab"];

/** What each value is called in menus and Settings. */
export const OPENS_LABEL: Record<Opens, string> = {
  here: "Full page",
  tab: "New tab",
  right: "To the right",
  "peek-side": "Side peek",
  "peek-center": "Center peek",
  stack: "Side stack",
};
