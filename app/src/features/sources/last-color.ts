// The highlight colour used last, in a PDF or on a page kept from the web: a
// comment's highlight gets it, and it is marked in the bar.

import type { HighlightColor } from "../../lib/vault/source-types";
import { HIGHLIGHT_COLORS } from "./colors";

const KEY = "kasten.highlight.color";

export function lastColor(): HighlightColor {
  try {
    const saved = localStorage.getItem(KEY);
    return (HIGHLIGHT_COLORS as readonly string[]).includes(saved ?? "") ? (saved as HighlightColor) : "yellow";
  } catch {
    return "yellow";
  }
}

export function keepColor(color: HighlightColor): void {
  try {
    localStorage.setItem(KEY, color);
  } catch {
    // Yellow it is, next time.
  }
}
