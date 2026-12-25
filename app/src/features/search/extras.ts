// What other parts bring to Search. Each is off, and nothing of it shows,
// until it is there: a part is turned on by its line here.

import type { ComponentType } from "react";

import type { ReplaceScope } from "../../lib/vault/replace-types";

/** The filter "By", which writes `by:me` and `by:agent`: only once the index reads them. */
export const BY_FILTER: boolean = false;

/** Text that history holds and the notes no longer do, under the results. */
export const OldHits: ComponentType<{ query: string }> | null = null;

/** Replacing what was found, in every page it stands in. */
export const ReplacePanel: ComponentType<{ query: string; scope: ReplaceScope; onClose(): void }> | null = null;
