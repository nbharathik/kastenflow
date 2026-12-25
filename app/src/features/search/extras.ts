// What other parts bring to Search. They are fetched when they are first
// shown; one that is null or false is off, and nothing of it shows.

import { lazy, type ComponentType } from "react";

import type { ReplaceScope } from "../../lib/vault/replace-types";

/** The filter "By", which writes `by:me` and `by:agent`: only once the index reads them. */
export const BY_FILTER: boolean = false;

/** Text that history holds and the notes no longer do, under the results. */
export const OldHits: ComponentType<{ query: string }> | null = lazy(() => import("./old/OldHits").then((m) => ({ default: m.OldHits })));

/** Replacing what was found, in every page it stands in. */
export const ReplacePanel: ComponentType<{ query: string; scope: ReplaceScope; onClose(): void }> | null = lazy(() =>
  import("./replace/ReplacePanel").then((m) => ({ default: m.ReplacePanel })),
);
