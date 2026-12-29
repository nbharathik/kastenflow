// How a deck says that it follows its project's look. It is a field of the deck's theme, so that a deck given another theme no longer
// follows, and a deck opened by an editor that does not know the field keeps it.

import type { Theme } from "@kasten-slides/wasm";

export const FOLLOWS = "x-look";

/** The mark of the project's look the deck took; null when it follows none. */
export function followedMark(theme: Theme): string | null {
  const found = (theme as unknown as Record<string, unknown>)[FOLLOWS];
  const mark = typeof found === "object" && found !== null ? (found as { mark?: unknown }).mark : undefined;
  return typeof mark === "string" ? mark : null;
}

/** The theme as a look for other decks: whether this deck follows a project is its own. */
export function withoutFollowing(theme: Theme): Theme {
  const { [FOLLOWS]: _follows, ...rest } = theme as Theme & Record<string, unknown>;
  return rest as Theme;
}
