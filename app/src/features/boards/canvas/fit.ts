// How "fit everything in view" frames a board: air all round, and room at the
// left for the strip of tools, which would lie over the first things.

export const FIT = { padding: { top: 0.12, right: 0.12, bottom: 0.12, left: "96px" }, maxZoom: 1 } as const;

/** A board shown inside a page has no strip. */
export const FIT_EMBEDDED = { padding: 0.12, maxZoom: 1 } as const;
