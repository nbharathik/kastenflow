// Captures: the `capture` tag's database, which is where what the browser tab
// and the browser extension keep ends up. The sidebar has no entry for it; it
// opens from the command palette ("Go to Captures") and shows as the Tag Database.

import { tagPlace } from "../tags/place";

/** The tag every capture carries. */
export const CAPTURES_TAG = "capture";

/** Where "Go to Captures" goes: the tag's database. */
export const capturesPlace = tagPlace(CAPTURES_TAG);
