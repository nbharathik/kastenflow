// The keys that highlight, the same in a PDF and on a page kept from the web:
// 1 to 5 for the colours, or Alt+1 to Alt+5 where Settings turns single
// letters off; what the tooltips show is what works.

import type { HighlightColor } from "../../lib/vault/source-types";
import { HIGHLIGHT_COLORS } from "../sources/colors";
import { usePrefs } from "../workspace/prefs";

/** A key as it works now: "1", or "Alt+1". */
export const keyNow = (key: string, single = usePrefs.getState().singleKeys): string => (single ? key : `Alt+${key}`);

/** Whether `event` is `key` as it works now. Alt can change what a key types, so with it the key itself counts too. */
export function isKeyNow(event: KeyboardEvent, key: string, code: string): boolean {
  if (event.ctrlKey || event.metaKey || event.shiftKey) return false;
  if (usePrefs.getState().singleKeys) return !event.altKey && event.key.toLowerCase() === key.toLowerCase();
  return event.altKey && (event.key.toLowerCase() === key.toLowerCase() || event.code === code);
}

/** The colour a key press means, if it is one of the five. */
export const colorOfKey = (event: KeyboardEvent): HighlightColor | null => HIGHLIGHT_COLORS.find((_, i) => isKeyNow(event, String(i + 1), `Digit${i + 1}`)) ?? null;
