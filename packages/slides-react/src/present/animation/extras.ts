// "Start again" in the show: R plays the animations of the slide from their beginning. Only a deck that has some lists the key.

import type { ChromeExtras } from "../runtime/chrome.js";
import { AGAIN_KEY } from "../runtime/keys.js";

export const withAgain = (extras: ChromeExtras, any: boolean, again: () => void): ChromeExtras => (any ? { ...extras, keys: { ...extras.keys, restart: again, again }, rows: [...(extras.rows ?? []), AGAIN_KEY] } : extras);
