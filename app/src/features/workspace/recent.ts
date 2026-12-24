// Pages opened lately, newest first, kept for each vault
// (`vault-window.ts`): a convenience for Home, the palette and Quick glance.

import { keep } from "./vault-window";

export const MAX_RECENT = 20;

export const saveRecent = (recent: string[]): void => keep({ recent });
